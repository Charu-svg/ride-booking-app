const crypto = require('crypto');
const Razorpay = require('razorpay');
const Payment = require('../models/Payment');
const Ride = require('../models/Ride');
const User = require('../models/User');
const WalletTransaction = require('../models/WalletTransaction');
const config = require('../config/config');
const { isWebhookSignatureValid } = require('../utils/webhook');

let razorpayInstance = null;
const getRazorpay = () => {
  if (!razorpayInstance) {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      throw new Error('Razorpay credentials are not configured');
    }
    razorpayInstance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  return razorpayInstance;
};

const createOrder = async (req, res, next) => {
  const { rideId, tip = 0 } = req.body;

  try {
    const payment = await Payment.findOne({ ride: rideId });

    if (!payment) {
      return res.status(404).json({ error: { message: 'Payment not found' } });
    }
    if (payment.rider.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: { message: 'Not authorized to pay for this ride' } });
    }

    const parsedTip = Number(tip);
    if (!Number.isFinite(parsedTip) || parsedTip < 0 || parsedTip > 10000) {
      return res.status(400).json({ error: { message: 'Invalid tip amount' } });
    }

    if (payment.paymentStatus === 'succeeded') {
      return res.status(200).json({ success: true, alreadyPaid: true, payment });
    }

    const totalAmount = Math.round((payment.amount + parsedTip) * 100);

    const order = await getRazorpay().orders.create({
      amount: totalAmount,
      currency: 'INR',
      receipt: `ride_${rideId}`,
      notes: { rideId, riderId: payment.rider.toString(), driverId: payment.driver.toString() },
    });

    payment.razorpayOrderId = order.id;
    payment.tip = parsedTip;
    await payment.save();

    res.status(200).json({
      success: true,
      orderId: order.id,
      amount: totalAmount,
      currency: 'INR',
      keyId: process.env.RAZORPAY_KEY_ID,
      payment,
    });
  } catch (err) {
    next(err);
  }
};

const verifyPayment = async (req, res, next) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, rideId } = req.body;

  try {
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !rideId) {
      return res.status(400).json({ error: { message: 'Missing payment details' } });
    }
    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest('hex');

    const isAuthentic = expectedSignature === razorpay_signature;

    if (!isAuthentic) {
      return res.status(400).json({ error: { message: 'Payment verification failed' } });
    }

    const payment = await Payment.findOne({ ride: rideId });

    if (!payment) {
      return res.status(404).json({ error: { message: 'Payment not found' } });
    }
    if (payment.rider.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: { message: 'Not authorized to verify this payment' } });
    }
    if (payment.razorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ error: { message: 'Payment order does not match this ride' } });
    }

    const order = await getRazorpay().orders.fetch(razorpay_order_id);
    if (order.notes?.rideId !== rideId.toString() || order.notes?.riderId !== req.user._id.toString()) {
      return res.status(400).json({ error: { message: 'Invalid payment order' } });
    }
    const gatewayPayment = await getRazorpay().payments.fetch(razorpay_payment_id);
    if (gatewayPayment.order_id !== razorpay_order_id ||
        gatewayPayment.amount !== Math.round((payment.amount + (payment.tip || 0)) * 100)) {
      return res.status(400).json({ error: { message: 'Payment does not match this ride' } });
    }

    const updatedPayment = await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        rider: req.user._id,
        razorpayOrderId: razorpay_order_id,
        paymentStatus: { $ne: 'succeeded' },
      },
      {
        $set: {
          paymentStatus: 'succeeded',
          paidAt: new Date(),
          razorpayPaymentId: razorpay_payment_id,
          razorpaySignature: razorpay_signature,
        },
      },
      { new: true }
    );

    const finalPayment = updatedPayment || payment;

    if (global.io) {
      global.io.to(`user_${payment.rider}`).emit('payment_success', { rideId, payment: finalPayment });
    }

    res.status(200).json({ success: true, alreadyPaid: !updatedPayment, payment: finalPayment });
  } catch (err) {
    next(err);
  }
};

const handleWebhook = async (req, res, next) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body));
    const signature = req.headers['x-razorpay-signature'];
    if (!isWebhookSignatureValid(webhookSecret, rawBody, signature, config.isProduction)) {
      const missingSecret = config.isProduction && !webhookSecret;
      return res.status(missingSecret ? 503 : 400).json({
        error: {
          message: missingSecret ? 'Webhook secret is not configured' : 'Invalid webhook signature',
        },
      });
    }

    const payload = Buffer.isBuffer(req.body)
      ? JSON.parse(rawBody.toString('utf8'))
      : req.body;
    const event = payload.event;
    const paymentEntity = payload.payload?.payment?.entity;

    if (event === 'payment.captured' && paymentEntity) {
      const order_id = paymentEntity.order_id;
      const payment = await Payment.findOne({ razorpayOrderId: order_id });
      if (payment && payment.paymentStatus !== 'succeeded') {
        payment.paymentStatus = 'succeeded';
        payment.paidAt = new Date(paymentEntity.created_at * 1000);
        payment.razorpayPaymentId = paymentEntity.id;
        await payment.save();
      }

      if (!payment) {
        const order = await getRazorpay().orders.fetch(order_id);
        if (order?.notes?.type === 'wallet_recharge' && order?.notes?.userId) {
          const existing = await WalletTransaction.findOne({
            'meta.razorpayOrderId': order_id,
          });
          if (!existing) {
            const user = await User.findById(order.notes.userId);
            if (user) {
              const amount = order.amount / 100;
              try {
                const transaction = await WalletTransaction.create({
                  user: user._id,
                  type: 'credit',
                  source: 'recharge',
                  amount,
                  balanceAfter: (user.walletBalance || 0) + amount,
                  description: 'Wallet recharge via Razorpay',
                  meta: { razorpayOrderId: order_id, razorpayPaymentId: paymentEntity.id },
                });
                await User.findByIdAndUpdate(user._id, { $inc: { walletBalance: amount } });
              } catch (err) {
                if (err.code !== 11000) throw err;
              }
            }
          }
        }
      }
    }

    if (event === 'payment.failed' && paymentEntity) {
      const order_id = paymentEntity.order_id;
      const payment = await Payment.findOne({ razorpayOrderId: order_id });
      if (payment) {
        payment.paymentStatus = 'failed';
        await payment.save();
      }
    }

    res.status(200).json({ status: 'ok' });
  } catch (err) {
    next(err);
  }
};

const getPaymentByRide = async (req, res, next) => {
  try {
    const payment = await Payment.findOne({ ride: req.params.rideId })
      .populate('rider', 'name email')
      .populate('driver', 'name email');

    if (!payment) {
      return res.status(404).json({ error: { message: 'Payment not found' } });
    }

    res.status(200).json({ success: true, payment });
  } catch (err) {
    next(err);
  }
};

const getMyPayments = async (req, res, next) => {
  try {
    const payments = await Payment.find({
      [req.user.role === 'driver' ? 'driver' : 'rider']: req.user._id,
    })
      .populate('ride')
      .populate('rider', 'name email')
      .populate('driver', 'name email')
      .sort({ createdAt: -1 })
      .limit(50);

    res.status(200).json({ success: true, count: payments.length, payments });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createOrder,
  verifyPayment,
  handleWebhook,
  getPaymentByRide,
  getMyPayments,
};

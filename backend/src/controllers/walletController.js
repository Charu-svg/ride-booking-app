const crypto = require('crypto');
const Razorpay = require('razorpay');
const User = require('../models/User');
const WalletTransaction = require('../models/WalletTransaction');
const Payment = require('../models/Payment');

let razorpayInstance = null;
const getRazorpay = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    const error = new Error('Razorpay credentials are not configured');
    error.statusCode = 503;
    throw error;
  }
  if (!razorpayInstance) {
    razorpayInstance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }
  return razorpayInstance;
};

const getWallet = async (req, res, next) => {
  try {
    const transactions = await WalletTransaction.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);

    res.status(200).json({
      success: true,
      balance: req.user.walletBalance || 0,
      defaultPaymentMethod: req.user.defaultPaymentMethod || 'cash',
      transactions,
    });
  } catch (err) {
    next(err);
  }
};

const createWalletOrder = async (req, res, next) => {
  const { amount } = req.body;

  try {
    const parsedAmount = parseFloat(amount);
    if (!parsedAmount || parsedAmount <= 0 || parsedAmount > 100000) {
      return res.status(400).json({ error: { message: 'Invalid amount (max ₹1,00,000)' } });
    }

    const order = await getRazorpay().orders.create({
      amount: Math.round(parsedAmount * 100),
      currency: 'INR',
      receipt: `wallet_${req.user._id}_${Date.now()}`,
      notes: { userId: req.user._id.toString(), type: 'wallet_recharge' },
    });

    res.status(200).json({
      success: true,
      orderId: order.id,
      amount: Math.round(parsedAmount * 100),
      currency: 'INR',
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (err) {
    next(err);
  }
};

const verifyWalletPayment = async (req, res, next) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, amount } = req.body;

  try {
    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ error: { message: 'Missing payment details' } });
    }

    const existing = await WalletTransaction.findOne({
      'meta.razorpayOrderId': razorpay_order_id,
    });
    if (existing) {
      const user = await User.findById(req.user._id);
      return res.status(200).json({
        success: true,
        alreadyVerified: true,
        balance: user?.walletBalance || 0,
        transaction: existing,
      });
    }

    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(body)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({ error: { message: 'Payment verification failed' } });
    }

    const order = await getRazorpay().orders.fetch(razorpay_order_id);
    if (order?.notes?.userId !== req.user._id.toString() || order?.notes?.type !== 'wallet_recharge') {
      return res.status(403).json({ error: { message: 'Payment order does not belong to this user' } });
    }
    const payment = await getRazorpay().payments.fetch(razorpay_payment_id);
    if (payment.order_id !== razorpay_order_id || payment.amount !== order.amount) {
      return res.status(400).json({ error: { message: 'Payment does not match the order' } });
    }

    const parsedAmount = order.amount / 100;

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ error: { message: 'Account not found' } });
    }

    let transaction;
    try {
      transaction = await WalletTransaction.create({
        user: user._id,
        type: 'credit',
        source: 'recharge',
        amount: parsedAmount,
        balanceAfter: (user.walletBalance || 0) + parsedAmount,
        description: 'Wallet recharge via Razorpay',
        meta: { razorpayOrderId: razorpay_order_id, razorpayPaymentId: razorpay_payment_id },
      });
    } catch (err) {
      if (err.code === 11000) {
        const existingTransaction = await WalletTransaction.findOne({
          'meta.razorpayOrderId': razorpay_order_id,
        });
        return res.status(200).json({
          success: true,
          alreadyVerified: true,
          balance: existingTransaction
            ? (await User.findById(req.user._id))?.walletBalance || 0
            : 0,
          transaction: existingTransaction,
        });
      }
      throw err;
    }

    await User.findByIdAndUpdate(user._id, { $inc: { walletBalance: parsedAmount } });
    const updatedUser = await User.findById(user._id);

    res.status(200).json({
      success: true,
      balance: updatedUser?.walletBalance || transaction.balanceAfter,
      transaction,
    });
  } catch (err) {
    next(err);
  }
};

const setDefaultPaymentMethod = async (req, res, next) => {
  const { method } = req.body;

  try {
    if (!['cash', 'upi', 'card', 'wallet'].includes(method)) {
      return res.status(400).json({ error: { message: 'Invalid payment method' } });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { defaultPaymentMethod: method },
      { new: true, runValidators: true }
    ).select('-password');

    res.status(200).json({
      success: true,
      defaultPaymentMethod: user.defaultPaymentMethod,
    });
  } catch (err) {
    next(err);
  }
};

const getPaymentMethods = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    res.status(200).json({
      success: true,
      defaultPaymentMethod: user.defaultPaymentMethod || 'cash',
    });
  } catch (err) {
    next(err);
  }
};

const getReceipts = async (req, res, next) => {
  try {
    const payments = await Payment.find({ rider: req.user._id })
      .populate('ride')
      .sort({ createdAt: -1 })
      .limit(50);

    res.status(200).json({
      success: true,
      count: payments.length,
      payments,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getWallet,
  createWalletOrder,
  verifyWalletPayment,
  setDefaultPaymentMethod,
  getPaymentMethods,
  getReceipts,
};

const mongoose = require('mongoose');

const walletTransactionSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['credit', 'debit'],
      required: true,
    },
    source: {
      type: String,
      enum: ['recharge', 'ride', 'refund', 'referral', 'adjustment', 'withdrawal'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
    },
    balanceAfter: {
      type: Number,
      required: true,
    },
    description: String,
    reference: {
      type: mongoose.Schema.Types.ObjectId,
    },
    referenceModel: String,
    meta: {
      type: mongoose.Schema.Types.Mixed,
    },
  },
  { timestamps: true }
);

walletTransactionSchema.index({ user: 1, createdAt: -1 });
walletTransactionSchema.index(
  { 'meta.razorpayOrderId': 1 },
  { unique: true, sparse: true }
);

module.exports = mongoose.model('WalletTransaction', walletTransactionSchema);

import api from './apiClient';

class WalletService {
  async getWallet() {
    const response = await api.get('/wallet');
    return response.data;
  }

  async addFunds(amount: number, method = 'upi') {
    const response = await api.post('/wallet/create-order', { amount, method });
    return response.data;
  }

  async verifyPayment(data: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) {
    const response = await api.post('/wallet/verify', data);
    return response.data;
  }

  async getPaymentMethods() {
    const response = await api.get('/wallet/payment-method');
    return response.data;
  }

  async setDefaultPaymentMethod(method: string) {
    const response = await api.put('/wallet/payment-method', { method });
    return response.data;
  }

  async getReceipts() {
    const response = await api.get('/wallet/receipts');
    return response.data;
  }
}

export default new WalletService();
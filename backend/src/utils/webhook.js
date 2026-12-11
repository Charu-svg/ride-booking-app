const crypto = require('crypto');

const verifyWebhookSignature = (secret, rawBody, signature) => {
  if (!secret || typeof signature !== 'string' || !/^[0-9a-f]+$/i.test(signature)) return false;
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody);
  const expected = crypto
    .createHmac('sha256', secret)
    .update(body)
    .digest('hex');
  if (expected.length !== signature.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(expected, 'hex'),
    Buffer.from(signature, 'hex')
  );
};

const isWebhookSignatureValid = (secret, rawBody, signature, isProduction) => {
  if (!secret) return !isProduction;
  return verifyWebhookSignature(secret, rawBody, signature);
};

module.exports = { verifyWebhookSignature, isWebhookSignatureValid };

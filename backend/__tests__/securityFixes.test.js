const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  generateToken,
  generateRefreshToken,
  verifyAccessToken,
  refreshAccessToken,
} = require('../src/utils/generateToken');
const { verifyWebhookSignature, isWebhookSignatureValid } = require('../src/utils/webhook');

describe('authentication token security', () => {
  test('access token is accepted and refresh token is rejected', () => {
    const id = '507f1f77bcf86cd799439011';
    expect(verifyAccessToken(generateToken(id)).id).toBe(id);
    expect(() => verifyAccessToken(generateRefreshToken(id))).toThrow();
  });

  test('refresh token creates a new access token', () => {
    const id = '507f1f77bcf86cd799439011';
    const result = refreshAccessToken(generateRefreshToken(id));
    expect(result.userId).toBe(id);
    expect(verifyAccessToken(result.accessToken).type).toBe('access');
  });
});

describe('webhook signature verification', () => {
  test('accepts the exact HMAC for raw bytes', () => {
    const secret = 'test-secret';
    const body = Buffer.from('{\"event\":\"payment.captured\"}');
    const signature = crypto
      .createHmac('sha256', secret)
      .update(body)
      .digest('hex');

    expect(verifyWebhookSignature(secret, body, signature)).toBe(true);
  });

  test('rejects modified bytes and malformed signatures', () => {
    const secret = 'test-secret';
    const body = Buffer.from('{\"event\":\"payment.failed\"}');
    const signature = crypto
      .createHmac('sha256', secret)
      .update(Buffer.from('{\"event\":\"payment.captured\"}'))
      .digest('hex');

    expect(verifyWebhookSignature(secret, body, signature)).toBe(false);
    expect(verifyWebhookSignature(secret, body, 'not-a-hex-signature')).toBe(false);
  });

  test('requires a configured signature secret in production', () => {
    const body = Buffer.from('{"event":"payment.captured"}');

    expect(isWebhookSignatureValid('', body, undefined, true)).toBe(false);
    expect(isWebhookSignatureValid('', body, undefined, false)).toBe(true);
  });
});

describe('publishing security', () => {
  test('public admin seeding and test-email routes are not exposed', () => {
    const routes = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'routes', 'authRoutes.js'),
      'utf8'
    );

    expect(routes).not.toContain('/seed-admin');
    expect(routes).not.toContain('/test-email');
  });

  test('admin seed does not contain a hardcoded password', () => {
    const seed = fs.readFileSync(
      path.join(__dirname, '..', 'src', 'seed', 'seedAdmin.js'),
      'utf8'
    );

    expect(seed).not.toContain("password: 'Venu@");
  });
});

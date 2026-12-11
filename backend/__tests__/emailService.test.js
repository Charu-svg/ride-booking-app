const mockSendMail = jest.fn();

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail: mockSendMail })),
}));
jest.mock('@sendgrid/mail', () => ({
  setApiKey: jest.fn(),
  send: jest.fn(),
}));

const envKeys = ['NODE_ENV', 'EMAIL_HOST', 'EMAIL_PORT', 'EMAIL_USER', 'EMAIL_PASS', 'EMAIL_FROM', 'SENDGRID_API_KEY'];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));

afterAll(() => {
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
});

beforeEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
  process.env.NODE_ENV = 'production';
  process.env.EMAIL_HOST = 'smtp.example.test';
  process.env.EMAIL_PORT = '587';
  process.env.EMAIL_USER = 'admin@example.test';
  process.env.EMAIL_PASS = 'test-password';
  process.env.EMAIL_FROM = 'no-reply@example.test';
  delete process.env.SENDGRID_API_KEY;
});

describe('email service configuration', () => {
  test('sends admin OTP through the configured SMTP transporter', async () => {
    mockSendMail.mockResolvedValue({ messageId: 'message-id' });
    const nodemailer = require('nodemailer');
    const { sendOtpEmail } = require('../src/services/emailService');

    await sendOtpEmail('admin@example.test', '123456');

    expect(nodemailer.createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.test',
      port: 587,
      secure: false,
      auth: { user: 'admin@example.test', pass: 'test-password' },
    });
    expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'admin@example.test',
      from: 'no-reply@example.test',
      subject: '[RideAdmin] Your Login Verification Code',
    }));
  });

  test('fails explicitly when no production email provider is configured', async () => {
    delete process.env.EMAIL_HOST;
    delete process.env.EMAIL_USER;
    delete process.env.EMAIL_PASS;
    const { sendEmail } = require('../src/services/emailService');

    await expect(sendEmail({
      to: 'admin@example.test',
      subject: 'Test',
      html: '<p>Test</p>',
    })).rejects.toThrow('Email provider is not configured');
  });
});

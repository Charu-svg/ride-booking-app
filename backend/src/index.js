const dotenv = require('dotenv');
const path = require('path');
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);

const nodeEnv = process.env.NODE_ENV || 'development';
dotenv.config({ path: path.resolve(__dirname, '..', `.env.${nodeEnv}`) });
dotenv.config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const http = require('http');
const connectDB = require('./config/db');
const config = require('./config/config');
const setupSocket = require('./socket/socketHandler');
const errorHandler = require('./middleware/errorHandler');
const logger = require('./utils/logger');

require('./models/User');
require('./models/Vehicle');
require('./models/Ride');
require('./models/Payment');
require('./models/Service');
require('./models/Notification');
require('./models/WalletTransaction');
require('./models/OtpVerification');
require('./models/EmergencyContact');
require('./models/SosEvent');
require('./models/Payout');
require('./models/CabBooking');
require('./models/AuditLog');

const authRoutes = require('./routes/authRoutes');
const rideRoutes = require('./routes/rideRoutes');
const adminRoutes = require('./routes/adminRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const serviceRoutes = require('./routes/serviceRoutes');
const walletRoutes = require('./routes/walletRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const addressRoutes = require('./routes/addressRoutes');
const sosRoutes = require('./routes/sosRoutes');
const payoutRoutes = require('./routes/payoutRoutes');
const cabBookingRoutes = require('./routes/cabBookingRoutes');

connectDB().then(async () => {
  const { seedServices } = require('./seed/seedServices');
  await seedServices();

  const { seedAdmin } = require('./seed/seedAdmin');
  await seedAdmin();

  await Promise.all([
    require('./models/Payment').createIndexes(),
    require('./models/WalletTransaction').createIndexes(),
  ]).catch((err) => console.error('Index creation failed:', err.message));
});

const app = express();

app.use(helmet());
app.use(mongoSanitize());

const allowedOrigins = config.isProduction
  ? [
      process.env.ADMIN_DASHBOARD_URL,
      'https://ride-booking-dashboard.onrender.com',
      'https://ride-admin-dashboard.onrender.com',
      'https://bumbblejobs.com',
      'https://www.bumbblejobs.com',
    ].filter(Boolean)
  : [
      process.env.ADMIN_DASHBOARD_URL,
      'http://localhost:5173',
      'http://localhost:5174',
      'http://localhost:8081',
      'http://localhost:8082',
      'http://localhost:8083',
      'http://localhost:8084',
      'http://localhost:8085',
      'http://localhost:19006',
      'http://192.168.1.9:5173',
    ].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    const isLocalDevelopmentOrigin = !config.isProduction &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || '');

    if (!origin || allowedOrigins.includes(origin) || isLocalDevelopmentOrigin) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));

app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), require('./controllers/paymentController').handleWebhook);

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const { otpRequestLimiter, otpVerifyLimiter, authLimiter, rideRequestLimiter, locationUpdateLimiter, paymentLimiter, adminLimiter } = require('./middleware/rateLimiters');

app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Ride Booking API is running',
    version: '1.0.0',
    mongoState: require('mongoose').connection.readyState,
  });
});

app.get('/health', async (req, res) => {
  try {
    const mongoose = require('mongoose');
    const mongoState = mongoose.connection.readyState;
    const mongoStates = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
    const dbOk = mongoState === 1;

    let driverCount = 0;
    if (dbOk) {
      try {
        driverCount = await mongoose.model('User').countDocuments({ role: 'driver', isOnline: true });
      } catch (e) {}
    }

    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? 'ok' : 'degraded',
      database: mongoStates[mongoState] || 'unknown',
      version: '1.0.0',
      uptime: Math.floor(process.uptime()),
      activeDrivers: driverCount,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({ status: 'error', error: err.message });
  }
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/otp', otpRequestLimiter);
app.use('/api/auth/twilio/otp/request', otpRequestLimiter);
app.use('/api/auth/admin/login-request-otp', otpRequestLimiter);

app.use('/api/auth', authRoutes);
app.post('/api/rides', rideRequestLimiter);
app.use('/api/rides', rideRoutes);
app.use('/api/admin', adminLimiter, adminRoutes);
app.use('/api/payments', paymentLimiter, paymentRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/addresses', locationUpdateLimiter, addressRoutes);
app.use('/api/sos', sosRoutes);
app.use('/api/payouts', payoutRoutes);
app.post('/api/cab-bookings', rideRequestLimiter);
app.use('/api/cab-bookings', cabBookingRoutes);

app.get(['/privacy', '/privacy-policy', '/privacy.html'], (req, res) => {
  res.sendFile(path.resolve(__dirname, '..', '..', 'privacy-policy.html'));
});

if (config.isProduction) {
  const adminDashboardPath = path.resolve(__dirname, '..', '..', 'admin-dashboard', 'dist');
  app.use(express.static(adminDashboardPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(adminDashboardPath, 'index.html'));
  });
}

app.use(errorHandler);

const server = http.createServer(app);

setupSocket(server);

const { startScheduledRideDispatcher } = require('./jobs/scheduledRideDispatcher');

server.listen(config.port, () => {
  logger.info(`Server running on port ${config.port} in ${config.nodeEnv} mode`);
  startScheduledRideDispatcher();
});

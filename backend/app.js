const express = require('express');
const axios = require('axios');
const { isMongoConnected, pingMongo } = require('./config/mongodb');
const { corsMiddleware, securityHeaders, authLimiter, contactLimiter, apiLimiter } = require('./middleware/security');
const { verifyAdminKey } = require('./middleware/adminAuth');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const studentRoutes = require('./routes/studentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const adminAuthRoutes = require('./routes/adminAuthRoutes');
const adminPushRoutes = require('./routes/adminPushRoutes');
const contactRoutes = require('./routes/contactRoutes');
const botRoutes = require('./routes/botRoutes');
const koraRoutes = require('./routes/koraRoutes');

function createApp() {
  const app = express();

  // Railway / Vercel sit behind a proxy; needed so rate limits see the real client IP
  app.set('trust proxy', 1);

  // Health check first: it must answer even if the database or a route is broken
  app.get('/api/health', async (req, res) => {
    let database = 'disconnected';
    try {
      if (isMongoConnected() && (await pingMongo())) database = 'connected';
    } catch {
      database = 'unknown';
    }
    res.json({ status: 'OK', timestamp: new Date().toISOString(), uptime: process.uptime(), database });
  });

  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(express.json({
    limit: '100kb',
    // Paystack webhook signatures are computed over the exact bytes received
    verify: (req, res, buf) => { req.rawBody = buf; }
  }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  app.use('/api', apiLimiter);

  // Diagnostics for Hubtel IP whitelisting. Admin only: the second one calls Hubtel for real.
  app.get('/api/my-ip', verifyAdminKey, async (req, res) => {
    try {
      const { data } = await axios.get('https://api.ipify.org?format=json', { timeout: 5000 });
      res.json({ success: true, publicIP: data.ip, requestIP: req.ip, forwardedFor: req.headers['x-forwarded-for'] });
    } catch {
      res.json({ success: false, requestIP: req.ip, forwardedFor: req.headers['x-forwarded-for'], message: 'Could not fetch public IP' });
    }
  });

  app.get('/api/test-hubtel', verifyAdminKey, async (req, res, next) => {
    try {
      const { initiatePayment } = require('./utils/hubtelService');
      const result = await initiatePayment(
        1.0, `TEST-${Date.now()}`, 'Hubtel connectivity test', 'Test Student', 'test@example.com', '233241234567'
      );
      const ok = Boolean(result.success && result.data && result.data.checkoutUrl);
      res.json({ success: ok, checkoutUrl: ok ? result.data.checkoutUrl : undefined, result });
    } catch (error) {
      next(error);
    }
  });

  app.get('/', (req, res) => {
    res.json({ message: 'Knektpay API', version: '2.1.0', health: 'GET /api/health' });
  });

  // Credential and code-sending endpoints get a tighter limit than the rest of the API
  ['register', 'login', 'forgot-password', 'verify-reset-code', 'reset-password'].forEach((p) => {
    app.use(`/api/student/${p}`, authLimiter);
    app.use(`/api/students/${p}`, authLimiter);
  });
  app.use('/api/contact/submit', contactLimiter);
  app.use('/api/admin-auth/request-code', authLimiter);
  app.use('/api/admin-auth/verify-code', authLimiter);

  // Kora Mobile Money, test mode only (off unless KORA_TEST_CHECKOUT=true on a local database)
  app.use('/api/student/kora', koraRoutes);
  app.use('/api/student', studentRoutes);
  app.use('/api/students', studentRoutes);
  app.use('/api/admin-auth', adminAuthRoutes);
  app.use('/api/admin/push', adminPushRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/contact', contactRoutes);
  // WhatsApp support bot: read-only status lookups, protected by BOT_API_KEY
  app.use('/api/bot', botRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };

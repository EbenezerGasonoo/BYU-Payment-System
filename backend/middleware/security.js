const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const DEV_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function allowedOrigins() {
  return [
    process.env.FRONTEND_URL,
    'https://knektpay.com',
    'https://byupay.vercel.app', // old address, kept so existing links and installs still work
    ...(process.env.CORS_ORIGINS || '').split(',')
  ]
    .map((o) => (o || '').trim().replace(/\/$/, ''))
    .filter(Boolean);
}

function isAllowedOrigin(origin) {
  // No Origin header: server-to-server calls (payment webhooks, health checks)
  if (!origin) return true;
  if (allowedOrigins().includes(origin)) return true;
  return process.env.NODE_ENV !== 'production' && DEV_ORIGIN.test(origin);
}

const corsMiddleware = cors({
  origin(origin, cb) {
    if (isAllowedOrigin(origin)) return cb(null, true);
    console.warn(`CORS blocked origin: ${origin}. Add it to CORS_ORIGINS if it is yours.`);
    return cb(null, false);
  }
});

const securityHeaders = helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } });

const limiter = (windowMs, max, message) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message }
  });

// Credential endpoints: slow down password guessing and code spamming
const authLimiter = limiter(15 * 60 * 1000, 20, 'Too many attempts. Try again in a few minutes.');
const contactLimiter = limiter(60 * 60 * 1000, 10, 'Too many messages. Try again later.');
const apiLimiter = limiter(60 * 1000, 300, 'Too many requests. Slow down.');

module.exports = { corsMiddleware, securityHeaders, isAllowedOrigin, authLimiter, contactLimiter, apiLimiter };

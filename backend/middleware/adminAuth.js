const crypto = require('crypto');
const { verifySessionToken } = require('../utils/adminSession');

// Compare in constant time so the key cannot be guessed byte by byte
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function isMasterKey(key) {
  const expected = process.env.ADMIN_KEY;
  return Boolean(key && expected && safeEqual(key, expected));
}

// Accepts the admin key, or a session from signing in with an emailed code
function isValidAdminKey(key) {
  return isMasterKey(key) || Boolean(verifySessionToken(key));
}

function verifyAdminKey(req, res, next) {
  const key = req.headers['x-admin-key'];
  if (isMasterKey(key)) {
    req.admin = { method: 'key' };
    return next();
  }
  const session = verifySessionToken(key);
  if (session) {
    req.admin = { method: 'email', email: session.email };
    return next();
  }
  return res.status(403).json({ success: false, message: 'Unauthorized: Invalid admin key' });
}

module.exports = { verifyAdminKey, isValidAdminKey };

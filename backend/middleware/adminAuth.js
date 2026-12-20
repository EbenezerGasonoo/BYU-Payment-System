const crypto = require('crypto');

// Compare in constant time so the key cannot be guessed byte by byte
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function isValidAdminKey(key) {
  const expected = process.env.ADMIN_KEY;
  return Boolean(key && expected && safeEqual(key, expected));
}

function verifyAdminKey(req, res, next) {
  if (!isValidAdminKey(req.headers['x-admin-key'])) {
    return res.status(403).json({ success: false, message: 'Unauthorized: Invalid admin key' });
  }
  next();
}

module.exports = { verifyAdminKey, isValidAdminKey };

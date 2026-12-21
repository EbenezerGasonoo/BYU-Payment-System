const crypto = require('crypto');

// Signed admin sessions for people who sign in with an emailed code.
// The token is sent in the same x-admin-key header as the admin key, so every admin route accepts it.
// Format: kps.<payload>.<signature>, payload = { e: email, x: expiry in ms }.
// The signing secret comes from ADMIN_SESSION_SECRET, or is derived from ADMIN_KEY,
// so changing the admin key also signs everyone out.

const PREFIX = 'kps';
const SESSION_HOURS = 12;

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function signingSecret() {
  if (process.env.ADMIN_SESSION_SECRET) return process.env.ADMIN_SESSION_SECRET;
  if (!process.env.ADMIN_KEY) return null;
  return crypto.createHash('sha256').update(`knektpay-admin-session:${process.env.ADMIN_KEY}`).digest('hex');
}

const sign = (data, secret) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

function createSessionToken(email) {
  const secret = signingSecret();
  if (!secret) throw new Error('ADMIN_KEY or ADMIN_SESSION_SECRET must be set to sign admin sessions');
  const expiresAt = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const payload = b64url(JSON.stringify({ e: email, x: expiresAt }));
  return { token: `${PREFIX}.${payload}.${sign(payload, secret)}`, expiresAt };
}

// Returns { email, expiresAt } for a valid, unexpired token, otherwise null
function verifySessionToken(token) {
  const secret = signingSecret();
  if (!secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX) return null;
  const expected = Buffer.from(sign(parts[1], secret));
  const given = Buffer.from(parts[2]);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  try {
    const { e, x } = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof e !== 'string' || typeof x !== 'number' || x <= Date.now()) return null;
    // Someone taken off the allow-list loses access at once, even with a live session
    if (!allowedAdminEmails().includes(e)) return null;
    return { email: e, expiresAt: x };
  } catch {
    return null;
  }
}

// ADMIN_EMAILS: comma-separated list of people who may sign in with an emailed code
function allowedAdminEmails() {
  return String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

module.exports = { createSessionToken, verifySessionToken, allowedAdminEmails, SESSION_HOURS };

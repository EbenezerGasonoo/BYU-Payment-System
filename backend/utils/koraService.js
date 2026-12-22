/**
 * Kora (Korapay) client: Ghana Mobile Money pay-ins, SANDBOX ONLY for now.
 * Docs: https://developers.korapay.com/docs/mobile-money-apis
 *
 * Used by the test-mode checkout in routes/koraRoutes.js. Every call refuses a key that is not
 * a test key, so nothing here can move real money until that guard is deliberately removed.
 */

const axios = require('axios');
const crypto = require('crypto');

const BASE_URL = 'https://api.korapay.com/merchant/api/v1';

// Kora's published test wallets: https://developers.korapay.com/docs/testing-your-integration
const SANDBOX_GHS = {
  success: { number: '233240000000', otp: '123456', pin: '1234' },
  failed: { number: '233274611986', otp: '123456', pin: '1234' }
};

const secretKey = () => String(process.env.KORA_SECRET_KEY || '').trim();
const isConfigured = () => secretKey().startsWith('sk_test_');

// Only a database on this computer, or none at all
const LOCAL_DATABASE = /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^,@]*)?$/;

/**
 * Whether students may pay with Kora test money. A test payment marks a request paid, so this
 * must stay off wherever real requests live: production, Railway, or any hosted database.
 */
function isTestCheckoutEnabled(env = process.env) {
  return env.KORA_TEST_CHECKOUT === 'true' &&
    String(env.KORA_SECRET_KEY || '').trim().startsWith('sk_test_') &&
    env.NODE_ENV !== 'production' &&
    !env.RAILWAY_ENVIRONMENT &&
    (!env.MONGODB_URI || LOCAL_DATABASE.test(env.MONGODB_URI));
}

/** "024 123 4567" or "+233 24 123 4567" as Kora wants it (233241234567), or null if not Ghanaian. */
function ghanaNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '').replace(/^00/, '');
  const match = /^(?:2330?|0)?([25]\d{8})$/.exec(digits);
  return match ? `233${match[1]}` : null;
}

async function call(method, path, body) {
  if (!secretKey()) throw new Error('KORA_SECRET_KEY is not set in backend/.env');
  if (!isConfigured()) throw new Error('KORA_SECRET_KEY is not a test key (sk_test_...); refusing to call Kora');
  try {
    const { data } = await axios({
      method,
      url: `${BASE_URL}${path}`,
      data: body,
      timeout: 30000,
      headers: { Authorization: `Bearer ${secretKey()}` }
    });
    if (!data || data.status !== true) throw new Error(data?.message || 'Kora rejected the request');
    return data.data;
  } catch (error) {
    if (!error.response) throw error;
    // Rethrow without the axios error itself: it carries the secret key in its headers
    const { status, data } = error.response;
    const wrapped = new Error(`Kora ${status}: ${data?.message || 'request failed'}`);
    wrapped.status = status;
    wrapped.koraMessage = status < 500 && status !== 401 && status !== 403 ? data?.message : undefined;
    wrapped.details = data?.data;
    throw wrapped;
  }
}

/** Start a GHS Mobile Money charge. The result's auth_model says what the payer does next. */
const chargeMobileMoney = ({ reference, amountGHS, email, name, phone, description }) =>
  call('post', '/charges/mobile-money', {
    reference,
    amount: amountGHS,
    currency: 'GHS',
    description,
    customer: { name, email },
    mobile_money: { number: phone }
  });

/** Send the OTP the payer received. `transactionReference` is Kora's KPY-PAY-... value. */
const authorizeOtp = (transactionReference, token) =>
  call('post', '/charges/mobile-money/authorize', { reference: transactionReference, token });

/**
 * Sandbox stand-in for the payer typing their wallet PIN on their phone.
 * This path is not in Kora's published guides; it worked against the sandbox on 2026-12-22.
 */
const sandboxAuthorizePin = (transactionReference, pin) =>
  call('post', '/charges/mobile-money/sandbox/authorize-stk', { reference: transactionReference, pin });

const verifyCharge = (reference) => call('get', `/charges/${encodeURIComponent(reference)}`);

/** Kora signs only the JSON of the webhook's `data` object: hex HMAC-SHA256 with the secret key. */
function verifyWebhookSignature(body, signature) {
  if (!secretKey() || !body?.data || typeof signature !== 'string') return false;
  const expected = crypto.createHmac('sha256', secretKey()).update(JSON.stringify(body.data)).digest();
  const received = Buffer.from(signature, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

module.exports = {
  SANDBOX_GHS,
  isConfigured,
  isTestCheckoutEnabled,
  ghanaNumber,
  chargeMobileMoney,
  authorizeOtp,
  sandboxAuthorizePin,
  verifyCharge,
  verifyWebhookSignature
};

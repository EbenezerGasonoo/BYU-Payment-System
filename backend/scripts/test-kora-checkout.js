// Kora test checkout routes with Kora stubbed and in-memory data.
// Run: node --test scripts/test-kora-checkout.js
process.env.MONGODB_URI = '';
process.env.KORA_SECRET_KEY = 'sk_test_stubbed';
process.env.KORA_TEST_CHECKOUT = 'true';
delete process.env.NODE_ENV;
delete process.env.RAILWAY_ENVIRONMENT;

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const sent = [];
const emailService = require('../utils/emailService');
for (const name of Object.keys(emailService)) emailService[name] = async () => { sent.push(name); };
const cardProvider = require('../utils/cardProviderService');
cardProvider.issueVirtualCard = async () => { sent.push('issue'); return { success: false }; };

const { useMemoryStore } = require('./lib/memoryStore');
const store = useMemoryStore();
const { Student, CardRequest } = require('../models');
const { issueToken } = require('../utils/studentAuth');
const kora = require('../utils/koraService');

const fake = {};
kora.chargeMobileMoney = async (args) => {
  fake.charges.push(args);
  if (fake.chargeError) throw fake.chargeError;
  return { status: fake.chargeStatus, auth_model: 'OTP', transaction_reference: 'KPY-1' };
};
kora.authorizeOtp = async (ref, otp) => {
  fake.otps.push([ref, otp]);
  return otp === '123456'
    ? { status: 'processing', auth_model: 'STK_PROMPT' }
    : { status: 'processing', auth_model: 'OTP', message: 'Invalid OTP', attempts_left: 2 };
};
kora.verifyCharge = async () => fake.verify;

let server; let base; let student; let request; let token;
const quiet = {};
before(async () => {
  for (const level of ['log', 'warn', 'error']) { quiet[level] = console[level]; console[level] = () => {}; }
  server = require('../app').createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api/student/kora`;
});
after(() => { Object.assign(console, quiet); server.close(); server.closeAllConnections(); });
beforeEach(async () => {
  process.env.MONGODB_URI = '';
  process.env.KORA_TEST_CHECKOUT = 'true';
  store.students.length = 0;
  store.requests.length = 0;
  sent.length = 0;
  Object.assign(fake, { charges: [], otps: [], chargeStatus: 'processing', chargeError: null, verify: { status: 'processing' } });
  student = await Student.create({ name: 'Ama', byuId: '1111111', email: 'ama@example.test', phone: '0240000000' });
  request = await CardRequest.create({
    studentId: student.id, amount: 10, totalPaidGHS: 120.75, requestToken: 'ABCDEF0123456789', paymentReference: 'BYU-1'
  });
  token = issueToken(student);
});

const send = async (method, path, body, headers = { Authorization: `Bearer ${token}` }) => {
  const res = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body)
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* plain-text webhook replies */ }
  return { status: res.status, body: json };
};
const charge = (extra) => send('POST', '/charge', { paymentReference: 'BYU-1', phoneNumber: '024 000 0000', ...extra });
const status = () => send('GET', '/status/BYU-1');
const paidInFull = { status: 'success', currency: 'GHS', amount_paid: '120.75' };
const webhook = (data, key = 'sk_test_stubbed') => send('POST', '/webhook', { event: 'charge.success', data }, {
  'x-korapay-signature': crypto.createHmac('sha256', key).update(JSON.stringify(data)).digest('hex')
});

test('is off in production, on Railway, without the switch, with a live key, or on a hosted database', () => {
  const on = { KORA_SECRET_KEY: 'sk_test_x', KORA_TEST_CHECKOUT: 'true', MONGODB_URI: '' };
  const check = (extra) => kora.isTestCheckoutEnabled({ ...on, ...extra });
  assert.equal(check({}), true);
  assert.equal(check({ MONGODB_URI: 'mongodb://localhost:27017/dev' }), true);
  assert.equal(check({ NODE_ENV: 'production' }), false);
  assert.equal(check({ RAILWAY_ENVIRONMENT: 'production' }), false);
  assert.equal(check({ KORA_TEST_CHECKOUT: undefined }), false);
  assert.equal(check({ KORA_SECRET_KEY: 'sk_live_x' }), false);
  assert.equal(check({ MONGODB_URI: 'mongodb+srv://u:p@cluster.mongodb.net/app' }), false);
  assert.equal(check({ MONGODB_URI: 'mongodb://localhost:x@db.example.com/app' }), false);
  assert.equal(check({ MONGODB_URI: 'mongodb://localhost:27017,db.example.com/app' }), false);
});

test('when off, checkout routes and the webhook are closed', async () => {
  process.env.MONGODB_URI = 'mongodb+srv://u:p@cluster.mongodb.net/app';
  assert.equal((await send('GET', '/config')).body.enabled, false);
  assert.equal((await charge()).status, 404);
  assert.equal((await webhook({ reference: 'KORA-ABCDEF0123456789-AAAAAA' })).status, 404);
  assert.equal(fake.charges.length, 0);
});

test('a full payment marks the request paid without issuing a card or alerting anyone', async () => {
  const started = await charge({ amount: 1 });
  assert.equal(started.body.data.nextStep, 'OTP');
  assert.equal(fake.charges[0].amountGHS, 120.75);
  assert.equal(fake.charges[0].phone, '233240000000');

  const wrong = await send('POST', '/otp', { paymentReference: 'BYU-1', otp: '000000' });
  assert.deepEqual([wrong.body.data.nextStep, wrong.body.data.attemptsLeft], ['OTP', 2]);
  const right = await send('POST', '/otp', { paymentReference: 'BYU-1', otp: '123456' });
  assert.equal(right.body.data.nextStep, 'STK_PROMPT');
  assert.equal(fake.otps[1][0], 'KPY-1');

  assert.equal((await status()).body.status, 'pending');
  assert.equal(request.paymentStatus, 'pending');
  fake.verify = paidInFull;
  assert.equal((await status()).body.status, 'paid');
  assert.equal(request.paymentStatus, 'paid');
  assert.equal(request.status, 'pending');
  assert.match(request.paymentNote, /TEST/);
  assert.deepEqual(sent, []);
});

test('underpaying or paying in another currency is not accepted', async () => {
  await charge();
  for (const verify of [{ ...paidInFull, amount_paid: '1.00' }, { ...paidInFull, currency: 'NGN' }]) {
    fake.verify = verify;
    assert.equal((await status()).body.status, 'mismatch');
    assert.equal(request.paymentStatus, 'pending');
  }
});

test('a declined payment can be tried again', async () => {
  fake.chargeStatus = 'failed';
  const declined = await charge();
  assert.deepEqual([declined.body.data.status, declined.body.data.nextStep], ['failed', null]);
  fake.verify = { status: 'failed' };
  assert.equal((await status()).body.status, 'failed');
  assert.equal(request.status, 'pending');
  fake.chargeStatus = 'processing';
  assert.equal((await charge()).body.data.nextStep, 'OTP');
  assert.notEqual(fake.charges[0].reference, fake.charges[1].reference);
});

test('retrying after an unnoticed success does not charge twice', async () => {
  await charge();
  fake.verify = paidInFull;
  assert.equal((await charge()).body.data.status, 'success');
  assert.equal(fake.charges.length, 1);
  assert.equal(request.paymentStatus, 'paid');
});

test('a retry works when Kora never received the first attempt', async () => {
  fake.chargeError = new Error('timeout');
  assert.equal((await charge()).status, 502);
  fake.chargeError = null;
  const original = kora.verifyCharge;
  kora.verifyCharge = async () => { throw Object.assign(new Error('Kora 404'), { status: 404, koraMessage: 'not found' }); };
  try { assert.equal((await charge()).status, 200); } finally { kora.verifyCharge = original; }
});

test('students cannot touch each other\'s requests or skip signing in', async () => {
  const other = await Student.create({ name: 'Kofi', byuId: '2222222', email: 'kofi@example.test', phone: '0240000001' });
  token = issueToken(other);
  assert.equal((await charge()).status, 404);
  assert.equal((await send('POST', '/charge', { paymentReference: 'BYU-1' }, {})).status, 401);
});

test('bad numbers and naira requests are refused', async () => {
  assert.equal((await charge({ phoneNumber: '12345' })).status, 400);
  request.currency = 'NGN';
  assert.equal((await charge()).status, 400);
  assert.equal(fake.charges.length, 0);
});

test('the webhook needs a valid signature, checks with Kora, and accepts an earlier attempt', async () => {
  await charge();
  const first = request.gatewayReference;
  await charge();
  assert.equal((await webhook({ reference: first }, 'wrong')).status, 401);
  assert.equal((await webhook({ reference: first, status: 'success' })).status, 200);
  assert.equal(request.paymentStatus, 'pending');
  fake.verify = paidInFull;
  assert.equal((await webhook({ reference: first })).status, 200);
  assert.equal(request.paymentStatus, 'paid');
});

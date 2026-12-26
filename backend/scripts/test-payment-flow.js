/**
 * Payment confirmation, card issue, expiry, refunds and the card-ready text.
 * Everything external is stubbed: no database, no gateway, no email or SMS.
 * Run with: npm run test:payments
 */

process.env.ADMIN_KEY = 'test-admin-key';
process.env.PAYSTACK_SECRET_KEY = 'sk_test_stubbed';
process.env.FRONTEND_URL = 'https://app.example.test';
delete process.env.CARD_SIMULATION;

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');

// ── Stubs (must be in place before the routes load) ───────────────
const calls = {};
const record = (name, value) => (calls[name] ||= []).push(value);

const emailService = require('../utils/emailService');
for (const name of Object.keys(emailService)) {
  emailService[name] = async (...args) => { record(name, args); };
}

const hubtel = { status: 'pending' };
const hubtelService = require('../utils/hubtelService');
hubtelService.checkPaymentStatus = async (reference) => {
  record('hubtelStatus', reference);
  const paid = hubtel.paidReference ? reference === hubtel.paidReference : hubtel.status === 'paid';
  return { success: true, data: { status: paid ? 'paid' : 'unpaid' } };
};
hubtelService.initiatePayment = async (...args) => {
  record('hubtelCheckout', args);
  return { success: true, data: { checkoutUrl: 'https://checkout.example.test', checkoutId: 'chk-1' } };
};

const africasTalking = require('../utils/africasTalkingService');
let smsFails = false;
africasTalking.sendSmsNotification = async (message) => {
  if (smsFails) throw new Error('SMS provider down');
  record('sms', message);
  return { success: true };
};

const gateway = require('../utils/paymentGatewayService');
const paystack = { result: null };
gateway.verifyPaystackPayment = async () => paystack.result;

const cardProvider = require('../utils/cardProviderService');
cardProvider.issueVirtualCard = async () => {
  record('issue', true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  return {
    success: true, issuer: 'sudo', country: 'GH', cardId: 'card-1',
    cardNumber: '4111111111111234', cardholderName: 'AMA MENSAH', expiryDate: '12/28', cvv: '987'
  };
};

const cardIssuers = require('../utils/cardIssuers');
cardIssuers.isApiIssuer = (issuer) => issuer === 'sudo';
cardIssuers.terminateCard = async (card) => { record('terminate', card.id); return { success: true }; };

require('../utils/cardFloatService').safeDebitForCard = async (request) => { record('debit', request.id); };

let cronTick;
require('node-cron').schedule = (expression, fn) => { cronTick = fn; };

// In-memory card requests in place of the database
const { CardRequest, Student } = require('../models');
const rows = new Map();
const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => (
  value && typeof value === 'object' ? true : row[key] === value
));
const makeRequest = (data = {}) => {
  const id = data.id || `req-${rows.size + 1}`;
  const row = {
    id,
    studentId: 'student-1',
    status: 'pending',
    paymentStatus: 'pending',
    amount: 100,
    amountLocal: 1627.5,
    totalPaidGHS: 1627.5,
    currency: 'GHS',
    country: 'GH',
    requestToken: `TOKEN-${id}`,
    paymentReference: `PAY-${id}`,
    gatewayReference: `GW-${id}`,
    hubtelCheckoutId: `CHK-${id}`,
    virtualCardNumber: null,
    student: { name: 'Ama Mensah', email: 'ama@example.test', phone: '024 000 0000', countryCode: 'GH' },
    ...data,
    async save() { return this; },
    toJSON() { const { save, toJSON, ...rest } = this; return rest; }
  };
  rows.set(id, row);
  return row;
};
CardRequest.findByPk = async (id) => rows.get(String(id)) || null;
CardRequest.findOne = async ({ where }) => [...rows.values()].find((row) => matches(row, where)) || null;
CardRequest.findAll = async () => [...rows.values()].filter((r) => r.status === 'assigned' && r.expiresAt <= new Date());
Student.findOne = async () => null;

const app = express();
app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use('/api/student', require('../routes/studentRoutes'));
app.use('/api/admin', require('../routes/adminRoutes'));

// ── Helpers ───────────────────────────────────────────────────────
let server;
let base;
const admin = { 'x-admin-key': 'test-admin-key' };
const send = async (method, path, body, headers = admin) => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* plain-text webhook replies */ }
  return { status: res.status, body: json };
};

const webhook = (reference, secret = process.env.PAYSTACK_SECRET_KEY) => {
  const body = { event: 'charge.success', data: { reference } };
  const signature = crypto.createHmac('sha512', secret).update(JSON.stringify(body)).digest('hex');
  return send('POST', '/student/paystack/webhook', body, { 'x-paystack-signature': signature });
};

const hubtelCallback = (request, code = '0000') =>
  send('POST', '/student/hubtel-callback', { ResponseCode: code, Data: { ClientReference: request.paymentReference } }, {});

const paystackOk = (extra = {}) => ({ verified: true, simulated: false, currency: 'GHS', amountPaid: 1627.5, ...extra });

const quiet = {};
before(async () => {
  for (const level of ['log', 'warn']) { quiet[level] = console[level]; console[level] = () => {}; }
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  Object.assign(console, quiet);
  server.close();
});
beforeEach(() => {
  rows.clear();
  for (const key of Object.keys(calls)) delete calls[key];
  hubtel.status = 'pending';
  hubtel.paidReference = null;
  smsFails = false;
  paystack.result = paystackOk();
});
const count = (name) => (calls[name] || []).length;

// ── Tests ─────────────────────────────────────────────────────────
describe('Paystack', () => {
  test('a confirmed payment issues one card and texts the student', async () => {
    const r = makeRequest();
    const res = await send('GET', `/student/paystack/verify/${r.gatewayReference}`);
    assert.equal(res.status, 200);
    assert.equal(r.paymentStatus, 'paid');
    assert.equal(r.status, 'assigned');
    assert.equal(count('issue'), 1);
    assert.equal(count('debit'), 1);
    assert.equal(count('sms'), 1);
  });

  test('repeated callbacks never issue a second card', async () => {
    const r = makeRequest();
    await webhook(r.gatewayReference);
    await webhook(r.gatewayReference);
    await send('GET', `/student/paystack/verify/${r.gatewayReference}`);
    assert.equal(count('issue'), 1);
    assert.equal(count('debit'), 1);
    assert.equal(count('sms'), 1);
  });

  test('a redirect and webhook arriving together issue one card', async () => {
    const r = makeRequest();
    await Promise.all([
      webhook(r.gatewayReference),
      send('GET', `/student/paystack/verify/${r.gatewayReference}`)
    ]);
    assert.equal(count('issue'), 1);
    assert.equal(count('debit'), 1);
  });

  test('paying too little issues nothing', async () => {
    const r = makeRequest();
    paystack.result = paystackOk({ amountPaid: 1000 });
    const res = await send('GET', `/student/paystack/verify/${r.gatewayReference}`);
    assert.equal(res.status, 400);
    assert.equal(r.paymentStatus, 'pending');
    assert.equal(count('issue'), 0);
  });

  test('a webhook with a bad signature is rejected', async () => {
    const r = makeRequest();
    const res = await webhook(r.gatewayReference, 'wrong-secret');
    assert.equal(res.status, 401);
    assert.equal(r.paymentStatus, 'pending');
  });
});

describe('Hubtel', () => {
  test('checkout returns the student to their own tracking page', async () => {
    const r = makeRequest();
    await send('POST', '/student/initiate-hubtel-payment', { paymentReference: r.paymentReference });
    assert.equal(calls.hubtelCheckout[0][6], `https://app.example.test/track/${r.requestToken}`);
  });

  test('each new attempt gets its own reference, and paying on any of them counts', async () => {
    const paymentReference = 'BYU-1700000000000-ABCDEF12';
    const r = makeRequest({ paymentReference, hubtelCheckoutId: null });
    const start = () => send('POST', '/student/initiate-hubtel-payment', { paymentReference });
    await start();
    await start();
    assert.deepEqual(calls.hubtelCheckout.map((c) => c[1]), [paymentReference, `${paymentReference}-2`]);
    assert.ok(calls.hubtelCheckout.every((c) => c[1].length <= 32));

    hubtel.paidReference = paymentReference;
    await hubtelCallback({ paymentReference: `${paymentReference}-2` });
    assert.equal(r.paymentStatus, 'paid');
    assert.equal((await start()).status, 409);
  });

  test('a success callback is ignored until Hubtel confirms it', async () => {
    const r = makeRequest();
    await hubtelCallback(r);
    assert.equal(r.paymentStatus, 'pending');
    assert.equal(count('notifyAdminNewRequest'), 0);
  });

  test('a repeated callback records the payment once', async () => {
    const r = makeRequest();
    hubtel.status = 'paid';
    await hubtelCallback(r);
    await hubtelCallback(r);
    assert.equal(r.paymentStatus, 'paid');
    assert.equal(count('notifyAdminNewRequest'), 1);
  });

  test('a failure callback cannot cancel a payment that was made', async () => {
    const paid = makeRequest({ paymentStatus: 'paid' });
    await hubtelCallback(paid, '0001');
    assert.equal(paid.paymentStatus, 'paid');
    assert.equal(paid.status, 'pending');

    const unrecorded = makeRequest();
    hubtel.status = 'paid';
    await hubtelCallback(unrecorded, '0001');
    assert.notEqual(unrecorded.status, 'declined');
  });
});

describe('expiry', () => {
  test('an expired card is closed once and is not reissued by a late callback', async () => {
    const r = makeRequest();
    await webhook(r.gatewayReference);
    r.expiresAt = new Date(Date.now() - 1000);

    require('../utils/cronJobs').startCardExpiryJob();
    await cronTick();
    await cronTick();
    assert.equal(r.status, 'expired');
    assert.equal(r.cardStatus, 'terminated');
    assert.equal(count('terminate'), 1);
    assert.equal(count('notifyStudentCardExpired'), 1);

    await webhook(r.gatewayReference);
    assert.equal(count('issue'), 1);
    assert.equal(r.status, 'expired');
  });
});

describe('refunds', () => {
  const due = (r, reason = 'Card expired unused') => send('POST', `/admin/requests/${r.id}/refund-due`, { reason });

  test('declining a paid request records that a refund is owed', async () => {
    const r = makeRequest({ paymentStatus: 'paid' });
    await send('POST', '/admin/action', { requestId: r.id, action: 'declined' });
    assert.equal(r.refundStatus, 'due');
  });

  test('declining an unpaid request owes nothing', async () => {
    const r = makeRequest();
    await send('POST', '/admin/action', { requestId: r.id, action: 'declined' });
    assert.equal(r.refundStatus, undefined);
    assert.equal((await due(r)).status, 409);
  });

  test('due then sent, each only once', async () => {
    const r = makeRequest({ paymentStatus: 'paid', status: 'expired', virtualCardNumber: '4111111111111234' });
    assert.equal((await send('POST', `/admin/requests/${r.id}/refunded`, { reference: 'TX1' })).status, 409);
    assert.equal((await due(r)).status, 200);
    assert.equal((await due(r)).status, 409);
    assert.equal((await send('POST', `/admin/requests/${r.id}/refunded`, {})).status, 400);
    assert.equal((await send('POST', `/admin/requests/${r.id}/refunded`, { reference: 'TX1' })).status, 200);
    assert.equal(r.refundStatus, 'refunded');
    assert.equal(r.refundReference, 'TX1');
    assert.equal((await send('POST', `/admin/requests/${r.id}/refunded`, { reference: 'TX2' })).status, 409);
  });

  test('a card that can still be used blocks the refund', async () => {
    for (const extra of [{ status: 'assigned' }, { status: 'paid' }, { status: 'expired', needsManualClose: true }]) {
      const r = makeRequest({ paymentStatus: 'paid', virtualCardNumber: '4111111111111234', ...extra });
      assert.equal((await due(r)).status, 409);
    }
  });

  test('a request being refunded cannot get a card', async () => {
    const r = makeRequest({ paymentStatus: 'paid' });
    await due(r, 'Card could not be issued');
    const assigned = await send('POST', '/admin/assign', {
      requestId: r.id, cardNumber: '4111111111111111', cardholderName: 'AMA', expiryDate: '12/28', cvv: '123'
    });
    assert.notEqual(assigned.status, 200);
    assert.equal((await send('POST', '/admin/action', { requestId: r.id, action: 'paid' })).status, 409);
    await webhook(r.gatewayReference);
    assert.equal(r.virtualCardNumber, null);
    assert.equal(count('issue'), 0);
  });
});

describe('card-ready text', () => {
  test('carries the last four digits and the link, never the card details', async () => {
    const r = makeRequest();
    await webhook(r.gatewayReference);
    const { toPhone, message } = calls.sms[0];
    assert.equal(toPhone, '+233240000000');
    assert.match(message, /ending 1234/);
    assert.ok(message.includes(`https://app.example.test/track/${r.requestToken}`));
    assert.doesNotMatch(message, /4111111111111234|987|12\/28/);
  });

  test('a failed text does not stop the card', async () => {
    smsFails = true;
    const r = makeRequest();
    const res = await send('GET', `/student/paystack/verify/${r.gatewayReference}`);
    assert.equal(res.status, 200);
    assert.equal(r.status, 'assigned');
  });
});

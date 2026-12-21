// Payment settlement tests: the real student routes with fake Paystack, Hubtel and MTN and an in-memory store.
// Run: node scripts/test-payment-settlement.js (from backend/). No database, no real gateways, no live settings.
const path = require('path');
const crypto = require('crypto');
const B = path.join(__dirname, '..');
process.env.PAYSTACK_SECRET_KEY = 'sk_test_local_fake';
const req_ = (m) => require(path.join(B, 'node_modules', m));
const stub = (rel, exports) => { const p = require.resolve(path.join(B, rel)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

// ---- in-memory CardRequest store
const rows = [];
const student = { id: 's1', _id: 's1', byuId: '1234567', name: 'Test Student', email: 'student@example.test' };
const get = (o, k) => o[k];
const matches = (doc, where) => {
  for (const sym of Object.getOwnPropertySymbols(where)) {
    if (sym.description === 'or' && !where[sym].some((w) => matches(doc, w))) return false;
  }
  return Object.keys(where).every((k) => { const v = get(doc, k); return Array.isArray(v) ? v.includes(where[k]) : v === where[k]; });
};
const CardRequest = {
  findOne: async ({ where }) => rows.find((r) => matches(r, where)) || null,
  findByPk: async (id) => rows.find((r) => r.id === id) || null
};
stub('models/index.js', { CardRequest, Student: {} });
let n = 0;
const newRequest = (extra = {}) => {
  const r = { id: 'r' + (++n), studentId: 's1', student, requestToken: 'TOKEN' + n, paymentReference: 'BYU-REF-' + n, amount: 100, currency: 'GHS', amountLocal: 1250, totalPaidGHS: 1250, status: 'pending', paymentStatus: 'pending', refundStatus: 'none', ...extra, save: async () => {} };
  rows.push(r); return r;
};

// ---- fake gateways
const paystack = {}; // reference -> 'paid' | 'unpaid' | 'down'
const hubtel = {};   // checkoutId -> 'paid' | 'unpaid' | 'notfound' | 'down'
const mtn = {};
let refN = 0, hubN = 0;
const real = require(path.join(B, 'utils', 'paymentGatewayService.js'));
stub('utils/paymentGatewayService.js', {
  ...real,
  initializePaystackPayment: async ({ reference }) => { paystack[reference] = 'unpaid'; return { success: true, authorizationUrl: 'https://checkout.example.test/' + reference }; },
  verifyPaystackPayment: async (reference) => {
    const st = paystack[reference];
    if (st === 'down') return { success: false, error: 'ECONNRESET', httpStatus: null };
    if (st === 'paid') return { success: true, verified: true, status: 'success', amountPaid: 1250, currency: 'GHS', reference };
    if (!st) return { success: false, error: 'not found', httpStatus: 400 };
    return { success: false, verified: false, status: 'abandoned' };
  }
});
stub('utils/hubtelService.js', {
  initiatePayment: async () => { const id = 'HUB' + (++hubN); hubtel[id] = 'unpaid'; return { success: true, data: { checkoutId: id, checkoutUrl: 'https://pay.example.test/' + id } }; },
  checkPaymentStatus: async (id) => {
    const st = hubtel[id];
    if (st === 'down') return { success: false, error: 'timeout', httpStatus: null };
    if (st === 'notfound' || !st) return { success: false, error: 'Not found', httpStatus: 404 };
    return { success: true, data: { status: st === 'paid' ? 'paid' : 'pending' } };
  }
});
stub('utils/mtnMomoService.js', { requestToPay: async () => ({}), checkPaymentStatus: async (id) => ({ success: true, data: { status: mtn[id] || 'PENDING' } }) });
const adminEmails = [], pushes = [];
stub('utils/emailService.js', { notifyAdminNewRequest: async (s, r) => { adminEmails.push(r.requestToken); }, sendVerificationEmail: async () => {}, notifyStudentCardAssigned: async () => {}, sendPasswordResetEmail: async () => {}, sendPasswordChangeConfirmationEmail: async () => {} });
stub('utils/push.js', { notifyAdmins: async (topic, p) => { pushes.push(p.title + ': ' + p.body); return 1; } });
stub('utils/notifications.js', { notifyCardReady: () => {} });
stub('utils/cardFloatService.js', { safeDebitForCard: async () => {} });
stub('utils/cardProviderService.js', { issueVirtualCard: async () => ({ success: false, country: 'GH', issuer: 'manual' }) }); // Ghana: cards assigned by hand
stub('utils/cardIssuers/index.js', { resolveCountryIssuer: () => ({ issuer: 'manual' }), isApiIssuer: () => false, setCardFrozen: async () => ({ success: false, manual: true }) });
stub('utils/studentAuth.js', {
  hashPassword: async () => '', verifyPassword: async () => false, validatePasswordStrength: () => null, issueToken: () => '',
  requireStudent: (req, res, next) => { req.student = student; next(); },
  canAccessStudent: (req, id) => String(id) === 's1',
  isLoginLocked: () => false, recordFailedLogin: () => {}, clearLoginAttempts: () => {}
});

const express = req_('express');
const app = express();
app.use(express.json({ verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use('/api/student', require(path.join(B, 'routes', 'studentRoutes.js')));
const srv = app.listen(0);
const base = `http://localhost:${srv.address().port}/api/student`;
const call = async (method, p, body, headers = {}) => {
  const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
  let j; try { j = await r.json(); } catch { j = null; }
  return { status: r.status, body: j };
};
let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + detail}`); ok ? pass++ : fail++; };
const state = (r) => `${r.paymentStatus}/${r.status}`;

(async () => {
  // 1. Paystack: two checkouts, the student pays the first
  let r = newRequest();
  const a = await call('POST', '/paystack/initialize', { requestToken: r.requestToken });
  const b = await call('POST', '/paystack/initialize', { requestToken: r.requestToken });
  paystack[a.body.reference] = 'paid';
  let v = await call('GET', '/paystack/verify/' + a.body.reference);
  check('Paystack: paying the OLDER checkout settles the request', v.status === 200 && r.paymentStatus === 'paid' && r.paidReference === a.body.reference, JSON.stringify(v.body) + ' ' + state(r));
  check('Paystack: request waits for a hand-assigned card', r.status === 'pending' && adminEmails.includes(r.requestToken), state(r));

  // 2. ...then also pays the second: staff are told
  paystack[b.body.reference] = 'paid';
  v = await call('GET', '/paystack/verify/' + b.body.reference);
  await new Promise((s) => setTimeout(s, 50));
  check('Paystack: a second paid checkout is flagged to staff, request unchanged', v.status === 200 && pushes.some((p) => p.startsWith('Possible double payment') && p.includes(b.body.reference)) && r.paidReference === a.body.reference, JSON.stringify(pushes));

  // 3. Webhook for an older checkout (student closed the tab)
  r = newRequest();
  const w1 = await call('POST', '/paystack/initialize', { requestToken: r.requestToken });
  await call('POST', '/paystack/initialize', { requestToken: r.requestToken });
  paystack[w1.body.reference] = 'paid';
  const raw = JSON.stringify({ event: 'charge.success', data: { reference: w1.body.reference } });
  const sig = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET_KEY).update(raw).digest('hex');
  const wr = await fetch(base + '/paystack/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'x-paystack-signature': sig }, body: raw });
  check('Paystack webhook: older checkout settles the request', wr.status === 200 && r.paymentStatus === 'paid', `${wr.status} ${state(r)}`);

  // 4. A reference from another request cannot settle this one
  const other = newRequest();
  const o = await call('POST', '/paystack/initialize', { requestToken: other.requestToken });
  paystack[o.body.reference] = 'paid';
  const mine = newRequest();
  await call('POST', '/paystack/initialize', { requestToken: mine.requestToken });
  const { settled } = { settled: null };
  v = await call('GET', '/paystack/verify/' + o.body.reference);
  check("Paystack: another request's payment never settles this one", mine.paymentStatus === 'pending' && other.paymentStatus === 'paid', `${state(mine)} ${state(other)}`);

  // 5. Hubtel: two checkouts, pays the first, status poll finds it
  r = newRequest();
  const h1 = await call('POST', '/initiate-hubtel-payment', { paymentReference: r.paymentReference });
  await call('POST', '/initiate-hubtel-payment', { paymentReference: r.paymentReference });
  hubtel[h1.body.data.checkoutId] = 'paid';
  v = await call('GET', '/check-payment-status/' + r.paymentReference);
  check('Hubtel: paying the OLDER checkout is found by the status check', v.body?.status === 'paid' && r.paymentStatus === 'paid', JSON.stringify(v.body));

  // 6. Cancel after paying (Paystack): refused, request moves on
  r = newRequest();
  const c1 = await call('POST', '/paystack/initialize', { requestToken: r.requestToken });
  paystack[c1.body.reference] = 'paid';
  v = await call('POST', '/payment-failed', { paymentReference: r.paymentReference });
  check('Cancel after paying (Paystack): refused and settled', v.status === 409 && v.body.paid === true && r.paymentStatus === 'paid' && r.status === 'pending', `${v.status} ${JSON.stringify(v.body)} ${state(r)}`);

  // 7. Cancel after paying (Hubtel, older checkout)
  r = newRequest();
  const hh = await call('POST', '/initiate-hubtel-payment', { paymentReference: r.paymentReference });
  await call('POST', '/initiate-hubtel-payment', { paymentReference: r.paymentReference });
  hubtel[hh.body.data.checkoutId] = 'paid';
  v = await call('POST', '/payment-failed', { paymentReference: r.paymentReference });
  check('Cancel after paying (Hubtel): refused and settled', v.status === 409 && r.paymentStatus === 'paid' && r.status === 'pending', `${v.status} ${state(r)}`);

  // 8. Cancel after paying (MTN prompt)
  r = newRequest({ mtnReferenceId: 'MTN-1' });
  mtn['MTN-1'] = 'SUCCESSFUL';
  v = await call('POST', '/payment-failed', { paymentReference: r.paymentReference });
  check('Cancel after paying (MTN): refused and settled', v.status === 409 && r.paymentStatus === 'paid', `${v.status} ${state(r)}`);

  // 9. Cancel when nothing was paid: cancelled
  r = newRequest();
  await call('POST', '/paystack/initialize', { requestToken: r.requestToken });
  await call('POST', '/initiate-hubtel-payment', { paymentReference: r.paymentReference });
  v = await call('POST', '/payment-failed', { paymentReference: r.paymentReference });
  check('Cancel with no payment: cancelled', v.status === 200 && r.paymentStatus === 'failed' && r.status === 'declined', `${v.status} ${state(r)}`);

  // 10. Cancel when a provider is unreachable: not cancelled
  r = newRequest();
  const d = await call('POST', '/paystack/initialize', { requestToken: r.requestToken });
  paystack[d.body.reference] = 'down';
  v = await call('POST', '/payment-failed', { paymentReference: r.paymentReference });
  check('Cancel while Paystack is unreachable: refused, request kept', v.status === 503 && r.status === 'pending' && r.paymentStatus === 'pending', `${v.status} ${state(r)}`);

  // 11. Cancel when Hubtel answers "no such payment" (4xx): cancelled
  r = newRequest({ hubtelCheckoutId: 'HUB-GONE' });
  hubtel['HUB-GONE'] = 'notfound';
  v = await call('POST', '/payment-failed', { paymentReference: r.paymentReference });
  check('Cancel when Hubtel has no such payment: cancelled', v.status === 200 && r.status === 'declined', `${v.status} ${state(r)}`);

  // 12. Request with no checkout at all: cancelled
  r = newRequest();
  v = await call('POST', '/payment-failed', { paymentReference: r.paymentReference });
  check('Cancel a request that never reached checkout: cancelled', v.status === 200 && r.status === 'declined', `${v.status} ${state(r)}`);

  // 13. Late Hubtel payment after a cancel: reopened
  r = newRequest();
  const late = await call('POST', '/initiate-hubtel-payment', { paymentReference: r.paymentReference });
  await call('POST', '/payment-failed', { paymentReference: r.paymentReference });
  const was = state(r);
  hubtel[late.body.data.checkoutId] = 'paid';
  const cb = await fetch(base + '/hubtel-callback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ResponseCode: '0000', Data: { ClientReference: r.paymentReference } }) });
  check('Late Hubtel payment after cancel: request reopened and paid', was === 'failed/declined' && cb.status === 200 && r.paymentStatus === 'paid' && r.status === 'pending' && adminEmails.includes(r.requestToken), `${was} -> ${state(r)}`);

  // 14. Late Paystack payment after a cancel: reopened
  r = newRequest();
  const lp = await call('POST', '/paystack/initialize', { requestToken: r.requestToken });
  await call('POST', '/payment-failed', { paymentReference: r.paymentReference });
  paystack[lp.body.reference] = 'paid';
  v = await call('GET', '/paystack/verify/' + lp.body.reference);
  check('Late Paystack payment after cancel: request reopened and paid', r.paymentStatus === 'paid' && r.status === 'pending', `${v.status} ${state(r)}`);

  // 15. Request made before this change (only the single field) still settles
  r = newRequest({ gatewayReference: 'TOKENOLD-ABC123', paymentGateway: 'paystack' });
  paystack['TOKENOLD-ABC123'] = 'paid';
  v = await call('GET', '/paystack/verify/TOKENOLD-ABC123');
  check('Older request (single reference only) still settles', v.status === 200 && r.paymentStatus === 'paid', `${v.status} ${state(r)}`);

  console.log(`\n${pass} passed, ${fail} failed`);
  srv.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

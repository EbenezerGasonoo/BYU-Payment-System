/**
 * The requests sent to Hubtel match its Online Checkout and Transaction Status Check reference:
 * https://developers.hubtel.com/docs/api-documentation/payment-apis/online-checkout
 * Nothing leaves this machine. Run with: npm run test:hubtel
 */
process.env.HUBTEL_API_ID = 'test-id';
process.env.HUBTEL_API_KEY = 'test-key';
process.env.HUBTEL_POS_SALES_ID = '11684';
process.env.FRONTEND_URL = 'https://app.example.test';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');

let sent;
let reply;
axios.post = async (url, body, options) => { sent = { url, body, options }; return { data: reply }; };
axios.get = async (url, options) => { sent = { url, options }; return { data: reply }; };
const { initiatePayment, checkPaymentStatus } = require('../utils/hubtelService');

before(() => { console.log = () => {}; });

test('a checkout carries every field Hubtel requires', async () => {
  reply = { responseCode: '0000', data: { checkoutUrl: 'https://pay.example.test/1', checkoutId: '1' } };
  const result = await initiatePayment(10.005, 'BYU-1700000000000-ABCDEF12', "Card - Ama O'Brien & Co! *50%*", 'Ama', 'a@example.test', '0240000000');
  assert.equal(result.success, true);
  assert.equal(sent.url, 'https://payproxyapi.hubtel.com/items/initiate');
  for (const field of ['totalAmount', 'description', 'callbackUrl', 'returnUrl', 'cancellationUrl', 'merchantAccountNumber', 'clientReference']) {
    assert.ok(sent.body[field], `${field} is missing`);
  }
  assert.equal(sent.body.merchantAccountNumber, '11684');
  assert.match(sent.body.description, /^[A-Za-z0-9 .-]+$/);
  assert.ok(String(sent.body.totalAmount).split('.')[1].length <= 2);
});

test('the status check asks by client reference on the account', async () => {
  reply = { responseCode: '0000', data: { status: 'Paid' } };
  const result = await checkPaymentStatus('ref-1');
  assert.equal(sent.url, 'https://api-txnstatus.hubtel.com/transactions/11684/status');
  assert.deepEqual(sent.options.params, { clientReference: 'ref-1' });
  assert.equal(result.data.status, 'paid');
});

test('unpaid is not paid', async () => {
  reply = { responseCode: '0000', data: { status: 'Unpaid' } };
  assert.equal((await checkPaymentStatus('ref-1')).data.status, 'unpaid');
});

test('with a relay set, the check goes there with the shared secret', async () => {
  process.env.HUBTEL_RELAY_URL = 'https://relay.example.test/';
  process.env.HUBTEL_RELAY_SECRET = 's'.repeat(32);
  delete require.cache[require.resolve('../utils/hubtelService')];
  const relayed = require('../utils/hubtelService');
  reply = { responseCode: '0000', data: { status: 'Paid' } };
  assert.equal((await relayed.checkPaymentStatus('ref-1')).data.status, 'paid');
  assert.equal(sent.url, 'https://relay.example.test/');
  assert.equal(sent.options.headers['X-Relay-Secret'], 's'.repeat(32));
  assert.match(sent.options.headers['X-Hubtel-Authorization'], /^Basic /);
  assert.equal(sent.options.headers.Authorization, undefined);
  assert.equal(sent.options.maxRedirects, 0);
});

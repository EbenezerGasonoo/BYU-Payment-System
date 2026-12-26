// Offline tests for the Kora client. Run: node --test scripts/test-kora-service.js
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const axios = require('axios');
const kora = require('../utils/koraService');

// Point the client's requests at a local stand-in for Kora
async function withFakeKora(reply, fn) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: raw ? JSON.parse(raw) : null });
      res.writeHead(reply.code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const id = axios.interceptors.request.use((config) => ({
    ...config, url: config.url.replace('https://api.korapay.com', `http://127.0.0.1:${server.address().port}`)
  }));
  try { await fn(seen); } finally { axios.interceptors.request.eject(id); server.close(); }
}

test('refuses to call Kora without a test key', async () => {
  await withFakeKora({ code: 200, body: { status: true, data: {} } }, async (seen) => {
    delete process.env.KORA_SECRET_KEY;
    await assert.rejects(kora.verifyCharge('x'), /not set/);
    process.env.KORA_SECRET_KEY = 'sk_live_abc';
    await assert.rejects(kora.verifyCharge('x'), /not a test key/);
    assert.equal(seen.length, 0);
  });
});

test('sends a GHS charge in the documented shape', async () => {
  process.env.KORA_SECRET_KEY = 'sk_test_abc';
  await withFakeKora({ code: 200, body: { status: true, data: { auth_model: 'OTP' } } }, async (seen) => {
    const data = await kora.chargeMobileMoney({ reference: 'KNEKT-12345', amountGHS: 10, email: 'a@b.co', name: 'A', phone: '233240000000' });
    assert.equal(data.auth_model, 'OTP');
    assert.equal(seen[0].url, '/merchant/api/v1/charges/mobile-money');
    assert.equal(seen[0].auth, 'Bearer sk_test_abc');
    assert.equal(seen[0].body.currency, 'GHS');
    assert.deepEqual(seen[0].body.mobile_money, { number: '233240000000' });
  });
});

test('errors never carry the secret key', async () => {
  process.env.KORA_SECRET_KEY = 'sk_test_topsecret';
  await withFakeKora({ code: 401, body: { status: false, message: 'invalid key' } }, async () => {
    await assert.rejects(kora.verifyCharge('x'), (err) => {
      assert.match(err.message, /Kora 401: invalid key/);
      assert.ok(!require('node:util').inspect(err, { depth: 10 }).includes('topsecret'));
      return true;
    });
  });
});

test('webhook signature covers the data object only', () => {
  process.env.KORA_SECRET_KEY = 'sk_test_abc';
  const body = { event: 'charge.success', data: { reference: 'KNEKT-12345', status: 'success' } };
  const sign = (key) => crypto.createHmac('sha256', key).update(JSON.stringify(body.data)).digest('hex');
  assert.equal(kora.verifyWebhookSignature(body, sign('sk_test_abc')), true);
  assert.equal(kora.verifyWebhookSignature(body, sign('wrong')), false);
  assert.equal(kora.verifyWebhookSignature(body, undefined), false);
  assert.equal(kora.verifyWebhookSignature({ event: 'x' }, sign('sk_test_abc')), false);
});

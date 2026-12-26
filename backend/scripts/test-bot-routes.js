// Tests for the WhatsApp bot status endpoint: phone matching and key checks.
// Run: node --test scripts/test-bot-routes.js   (no database needed)
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { toInternational } = require('../routes/botRoutes');

test('stored phone numbers become international digits', () => {
  assert.strictEqual(toInternational('024 123 4567', 'GH'), '233241234567');
  assert.strictEqual(toInternational('+233 24 123 4567', 'GH'), '233241234567');
  assert.strictEqual(toInternational('00233241234567', 'GH'), '233241234567');
  assert.strictEqual(toInternational('241234567', 'GH'), '233241234567');
  assert.strictEqual(toInternational('0803 123 4567', 'NG'), '2348031234567');
  assert.strictEqual(toInternational('+2348031234567', 'GH'), '2348031234567');
  assert.strictEqual(toInternational('', 'GH'), '');
});

function get(server, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const { port } = server.address();
    http.get({ port, path, headers }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body || '{}') }));
    }).on('error', reject);
  });
}

test('the endpoint refuses callers without the right key', async (t) => {
  const { createApp } = require('../app');
  const server = createApp().listen(0);
  t.after(() => server.close());

  delete process.env.BOT_API_KEY;
  assert.strictEqual((await get(server, '/api/bot/requests?phone=233241234567')).status, 503);

  process.env.BOT_API_KEY = 'test-key-123';
  assert.strictEqual((await get(server, '/api/bot/requests?phone=233241234567')).status, 403);
  assert.strictEqual((await get(server, '/api/bot/requests?phone=233241234567', { 'x-bot-key': 'wrong' })).status, 403);
});

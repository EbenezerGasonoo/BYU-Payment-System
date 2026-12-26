/**
 * What registration and the admin say when a BYU ID or email belongs to a deleted student.
 * No database and no email. Run with: npm run test:students
 */
process.env.ADMIN_KEY = 'test-admin-key';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const emailService = require('../utils/emailService');
for (const name of Object.keys(emailService)) emailService[name] = async () => {};

const { Student } = require('../models');
let found;
let created;
Student.findOne = async () => found;
Student.findByPk = async () => found;
Student.create = async (data) => { created = data; return { id: 'new', ...data, toJSON() { return data; } }; };

const app = express();
app.use(express.json());
app.use('/api/student', require('../routes/studentRoutes'));
app.use('/api/admin', require('../routes/adminRoutes'));

let server;
let base;
const log = console.log;
before(() => { console.log = () => {}; server = app.listen(0); base = `http://127.0.0.1:${server.address().port}/api`; });
after(() => { console.log = log; server.close(); });
beforeEach(() => { found = null; created = null; });

const post = async (path, body, headers = {}) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const person = { name: 'Ama Mensah', byuId: '12345678', email: 'ama@byupathway.edu', phone: '0240000000', countryCode: 'GH' };
const register = () => post('/student/register', { ...person, password: 'Str0ng!Passw0rd' });
const adminCreate = () => post('/admin/create-student', person, { 'x-admin-key': 'test-admin-key' });

test('a deleted student is told the account was closed, and nothing is created', async () => {
  found = { ...person, status: 'deleted' };
  const r = await register();
  assert.equal(r.status, 400);
  assert.match(r.body.message, /was closed.*support@knektpay\.com/);
  assert.ok(!JSON.stringify(r.body).includes(person.name));
  assert.equal(found.status, 'deleted');
  assert.equal(created, null);
});

test('an active student still sees that the account exists', async () => {
  found = { ...person, status: 'active' };
  assert.match((await register()).body.message, /already exists/);
});

test('a new student can register', async () => {
  assert.equal((await register()).status, 201);
  assert.equal(created.byuId, person.byuId);
});

test('the admin is pointed to the Deleted tab', async () => {
  found = { ...person, status: 'deleted' };
  const r = await adminCreate();
  assert.equal(r.status, 409);
  assert.match(r.body.message, /Ama Mensah.*Deleted tab/);
  assert.equal(created, null);
});

test('the admin still sees that an active student exists', async () => {
  found = { ...person, status: 'active' };
  assert.match((await adminCreate()).body.message, /already exists/);
});

const verify = (headers = { 'x-admin-key': 'test-admin-key' }) => fetch(`${base}/admin/users/abc/verify`, { method: 'PATCH', headers });

test('staff can mark an email as verified, and it is recorded as theirs', async () => {
  let saves = 0;
  found = { ...person, status: 'active', isVerified: false, verificationToken: 't', async save() { saves += 1; } };
  assert.equal((await verify()).status, 200);
  assert.equal(found.isVerified, true);
  assert.equal(found.verificationToken, null);
  assert.ok(found.verifiedByAdminAt instanceof Date);
  await verify();
  assert.equal(saves, 1);
});

test('verifying needs the admin key, and a deleted account must be restored first', async () => {
  found = { ...person, status: 'active', isVerified: false, async save() {} };
  assert.ok([401, 403].includes((await verify({})).status));
  assert.equal(found.isVerified, false);
  found.status = 'deleted';
  assert.equal((await verify()).status, 409);
  assert.equal(found.isVerified, false);
});

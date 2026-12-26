// Try the Kora test checkout in the browser with throwaway data.
// Uses no database, email, SMS, card issuer or other payment gateway: the only outside services
// are Kora's sandbox and the exchange-rate lookup. Everything is forgotten when it stops.
//
// Run from backend:   npm run kora:demo
// then from frontend: npm run dev:local
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Blank every setting in .env except the Kora key, before anything loads it. An empty value
// still counts as set, so later dotenv calls do not bring the real ones back.
const envFile = path.join(__dirname, '..', '.env');
const settings = fs.existsSync(envFile) ? dotenv.parse(fs.readFileSync(envFile)) : {};
for (const name of [...Object.keys(settings), 'MONGODB_URI', 'BREVO_API_KEY', 'ADMIN_KEY']) process.env[name] = '';
process.env.KORA_SECRET_KEY = settings.KORA_SECRET_KEY || '';
process.env.KORA_TEST_CHECKOUT = 'true';

const { useMemoryStore } = require('./lib/memoryStore');
useMemoryStore();
const { Student } = require('../models');
const { hashPassword } = require('../utils/studentAuth');
const { isTestCheckoutEnabled } = require('../utils/koraService');
const { createApp } = require('../app');

// Exists only in this process's memory, and the server only listens on this computer
const DEMO_STUDENT = { byuId: '1234567', password: 'kora-sandbox' };
const PORT = 3000; // where the frontend dev server sends /api

(async () => {
  if (!isTestCheckoutEnabled()) {
    console.error('Kora test checkout is off: KORA_SECRET_KEY in backend/.env must be a test key (sk_test_...).');
    process.exit(1);
  }
  await Student.create({
    name: 'Sandbox Student',
    byuId: DEMO_STUDENT.byuId,
    email: 'sandbox@example.com',
    phone: '0240000000',
    isVerified: true,
    password: await hashPassword(DEMO_STUDENT.password)
  });
  const server = createApp().listen(PORT, 'localhost', () => {
    console.log(`\nKora demo API on http://localhost:${PORT} (test money, throwaway data)`);
    console.log('Start the frontend with "npm run dev:local" and sign in with');
    console.log(`  BYU ID ${DEMO_STUDENT.byuId}, password ${DEMO_STUDENT.password}`);
  });
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Stop the other backend first.` : error.message);
    process.exit(1);
  });
})();

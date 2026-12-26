// Runs Kora's two Ghana test payments (one succeeds, one fails) against Kora's sandbox.
// Needs KORA_SECRET_KEY=sk_test_... in backend/.env. No real money and no KnektPay data.
// Run: npm run kora:sandbox
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const kora = require('../utils/koraService');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function finalStatus(reference) {
  let status;
  for (let i = 0; i < 10; i += 1) {
    ({ status } = await kora.verifyCharge(reference));
    if (status === 'success' || status === 'failed') break;
    await wait(3000);
  }
  return status;
}

async function runPayment(expected) {
  const wallet = kora.SANDBOX_GHS[expected];
  const reference = `KNEKT-SBX-${expected}-${Date.now()}`;
  console.log(`\n${expected === 'success' ? 'Payment that should succeed' : 'Payment that should fail'} (${wallet.number})`);

  let step = await kora.chargeMobileMoney({
    reference,
    amountGHS: 10,
    email: 'sandbox@example.com',
    name: 'Sandbox Student',
    phone: wallet.number,
    description: 'KnektPay sandbox test'
  });
  console.log(`  charge created: ${step.status}, next step ${step.auth_model}`);

  // Kora can decline at once and still name a next step, so only continue while it is processing
  if (step.status === 'processing' && step.auth_model === 'OTP') {
    step = await kora.authorizeOtp(step.transaction_reference, wallet.otp);
    console.log(`  OTP sent: ${step.status}, next step ${step.auth_model}`);
  }
  if (step.status === 'processing' && step.auth_model === 'STK_PROMPT') {
    try {
      const result = await kora.sandboxAuthorizePin(step.transaction_reference, wallet.pin);
      console.log(`  PIN sent: ${result?.status || 'accepted'}`);
    } catch (err) {
      // A declined test wallet may be reported here; the check below decides the outcome
      console.log(`  PIN step answered: ${err.message}`);
    }
  }

  const status = await finalStatus(reference);
  const ok = status === expected;
  console.log(`  ${ok ? '✓' : '✗'} final status: ${status} (expected ${expected})`);
  return ok;
}

(async () => {
  const results = [];
  for (const expected of ['success', 'failed']) {
    try {
      results.push(await runPayment(expected));
    } catch (err) {
      console.error(`  ✗ ${err.message}`, err.details || '');
      results.push(false);
    }
  }
  const passed = results.every(Boolean);
  console.log(passed ? '\nKora sandbox works.' : '\nKora sandbox test did not pass.');
  process.exit(passed ? 0 : 1);
})();

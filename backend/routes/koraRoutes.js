const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { Student, CardRequest } = require('../models');
const kora = require('../utils/koraService');
const { requireStudent, canAccessStudent } = require('../utils/studentAuth');

// Kora Mobile Money in the Ghana checkout, TEST MODE ONLY. No real money moves, so a payment
// made here must never lead to a real card: see kora.isTestCheckoutEnabled for where it can run.
// It also never issues a card and never emails or texts anyone.

const withStudent = [{ model: Student, as: 'student' }];
const isTestReference = (reference) => /^KORA-([0-9A-F]+)-[0-9A-F]{6}$/.exec(String(reference || ''));

const requireTestCheckout = (req, res, next) => {
  if (kora.isTestCheckoutEnabled()) return next();
  return res.status(404).json({ success: false, message: 'Kora is not available' });
};

// Kora's own wording ("Invalid OTP") is useful to the payer; anything else stays generic
const sendError = (res, error, fallback) => {
  console.error(`Kora: ${error.message}`);
  if (error.koraMessage) return res.status(400).json({ success: false, message: error.koraMessage });
  return res.status(502).json({ success: false, message: fallback });
};

const describeStep = (charge) => ({
  status: charge.status,
  nextStep: charge.status === 'processing' ? charge.auth_model : null,
  message: charge.message || null,
  attemptsLeft: charge.attempts_left ?? null
});

/** Ask Kora about a charge and mark its request paid once Kora confirms the full amount. */
async function settle(cardRequest, reference) {
  if (cardRequest.paymentStatus === 'paid') return 'paid';
  const charge = await kora.verifyCharge(reference);
  if (charge.status === 'failed') return 'failed';
  if (charge.status !== 'success') return 'pending';

  const expected = Number(cardRequest.totalPaidGHS);
  if (charge.currency !== 'GHS' || !(expected > 0) || !(Number(charge.amount_paid) >= expected - 0.01)) {
    console.warn('⚠️ Kora amount mismatch:', { reference, expected, paid: charge.amount_paid, currency: charge.currency });
    return 'mismatch';
  }

  const now = new Date();
  cardRequest.paymentStatus = 'paid';
  cardRequest.paidAt = now;
  cardRequest.paymentVerifiedAt = now;
  cardRequest.paymentNote = 'Kora TEST payment: no real money received';
  await cardRequest.save();
  return 'paid';
}

// Load the student's own request into req.cardRequest
const loadRequest = async (req, res, next) => {
  try {
    const paymentReference = String(req.params.paymentReference || req.body?.paymentReference || '');
    const cardRequest = paymentReference
      ? await CardRequest.findOne({ where: { paymentReference }, include: withStudent })
      : null;
    if (!cardRequest || !canAccessStudent(req, cardRequest.studentId)) {
      return res.status(404).json({ success: false, message: 'Card request not found' });
    }
    req.cardRequest = cardRequest;
    return next();
  } catch (error) {
    return next(error);
  }
};

// The OTP and PIN steps only make sense on a charge this checkout started
const requireCharge = (req, res, next) => {
  if (req.cardRequest.paymentGateway === 'kora' && req.cardRequest.koraTransactionReference) return next();
  return res.status(409).json({ success: false, message: 'Start the Kora payment first' });
};

// Tells the checkout whether to show Kora at all
router.get('/config', (req, res) => {
  const enabled = kora.isTestCheckoutEnabled();
  res.json({ success: true, enabled, ...(enabled && { testNumbers: { success: kora.SANDBOX_GHS.success, failed: kora.SANDBOX_GHS.failed } }) });
});

router.post('/charge', requireTestCheckout, requireStudent, loadRequest, async (req, res) => {
  const { cardRequest } = req;
  if ((cardRequest.currency || 'GHS') !== 'GHS') {
    return res.status(400).json({ success: false, message: 'Kora Mobile Money is only for payments in Ghana cedis' });
  }
  if (cardRequest.paymentStatus === 'paid') {
    return res.status(400).json({ success: false, message: 'This request is already paid' });
  }
  if (cardRequest.status !== 'pending' || cardRequest.paymentStatus === 'failed') {
    return res.status(400).json({ success: false, message: 'This request was cancelled. Please start a new one.' });
  }
  const phone = kora.ghanaNumber(req.body.phoneNumber);
  if (!phone) {
    return res.status(400).json({ success: false, message: 'Enter a Ghana Mobile Money number, like 024 123 4567' });
  }

  try {
    // Retrying must not start a second charge when the last one actually went through
    if (cardRequest.paymentGateway === 'kora' && isTestReference(cardRequest.gatewayReference)) {
      const previous = await settle(cardRequest, cardRequest.gatewayReference).catch((error) => {
        if (error.status === 404) return 'unknown'; // Kora never received it
        throw error;
      });
      if (previous === 'paid') return res.json({ success: true, data: { status: 'success', nextStep: null } });
    }

    // Saved before calling Kora, so a charge whose reply is lost can still be checked
    cardRequest.gatewayReference = `KORA-${cardRequest.requestToken}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    cardRequest.paymentGateway = 'kora';
    cardRequest.paymentMethod = 'momo-kora-test';
    cardRequest.koraTransactionReference = null;
    await cardRequest.save();

    // Charge the amount stored at request time, not whatever the client sends
    const charge = await kora.chargeMobileMoney({
      reference: cardRequest.gatewayReference,
      amountGHS: cardRequest.totalPaidGHS,
      email: cardRequest.student.email,
      name: cardRequest.student.name,
      phone,
      description: 'Knektpay card request (test)'
    });
    cardRequest.koraTransactionReference = charge.transaction_reference;
    await cardRequest.save();
    return res.json({ success: true, data: describeStep(charge) });
  } catch (error) {
    return sendError(res, error, 'Could not start the Kora payment. Please try again.');
  }
});

router.post('/otp', requireTestCheckout, requireStudent, loadRequest, requireCharge, async (req, res) => {
  const otp = String(req.body.otp || '').trim();
  if (!/^\d{4,8}$/.test(otp)) {
    return res.status(400).json({ success: false, message: 'Enter the code from your text message' });
  }
  try {
    const step = await kora.authorizeOtp(req.cardRequest.koraTransactionReference, otp);
    return res.json({ success: true, data: describeStep(step) });
  } catch (error) {
    return sendError(res, error, 'Could not check the code. Please try again.');
  }
});

// Test mode has no real phone to approve on, so this stands in for the payer's PIN
router.post('/simulate-approval', requireTestCheckout, requireStudent, loadRequest, requireCharge, async (req, res) => {
  try {
    const step = await kora.sandboxAuthorizePin(req.cardRequest.koraTransactionReference, kora.SANDBOX_GHS.success.pin);
    return res.json({ success: true, data: describeStep(step) });
  } catch (error) {
    return sendError(res, error, 'Could not approve the test payment. Please try again.');
  }
});

router.get('/status/:paymentReference', requireTestCheckout, requireStudent, loadRequest, requireCharge, async (req, res) => {
  try {
    const status = await settle(req.cardRequest, req.cardRequest.gatewayReference);
    return res.json({ success: true, status, requestToken: req.cardRequest.requestToken });
  } catch (error) {
    return sendError(res, error, 'Could not check the payment. Please try again.');
  }
});

// Kora's server-to-server notice, so a payment settles even if the student closes the tab
router.post('/webhook', requireTestCheckout, async (req, res) => {
  if (!kora.verifyWebhookSignature(req.body, req.get('x-korapay-signature'))) {
    return res.status(401).send('Invalid signature');
  }
  try {
    const { event, data } = req.body;
    const match = isTestReference(data.reference);
    if (event !== 'charge.success' || !match) return res.status(200).send('OK');

    // Found by request token, so an earlier attempt on the same request still counts
    const cardRequest = await CardRequest.findOne({ where: { requestToken: match[1] }, include: withStudent });
    if (cardRequest) await settle(cardRequest, data.reference);
    return res.status(200).send('OK');
  } catch (error) {
    console.error('Kora webhook error:', error.message);
    return res.status(500).send('Error'); // makes Kora retry
  }
});

module.exports = router;

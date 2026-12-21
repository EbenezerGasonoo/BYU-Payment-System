const express = require('express');
const crypto = require('crypto');
const { sendMail, isEmailConfigured } = require('../utils/mailer');
const { createSessionToken, allowedAdminEmails } = require('../utils/adminSession');

// Admin sign-in with a 6-digit code sent by email.
// Only addresses listed in ADMIN_EMAILS can get a code. The admin key keeps working as a backup.

const router = express.Router();

const CODE_MINUTES = 10;
const RESEND_SECONDS = 60;
const MAX_TRIES = 5;

// email -> { hash, expiresAt, sentAt, tries }. Kept in memory: a restart only means asking for a new code.
const pending = new Map();

const hashCode = (email, code) => crypto.createHash('sha256').update(`${email}:${code}`).digest();
const normalizeEmail = (value) => String(value || '').trim().toLowerCase();
const isEnabled = () => allowedAdminEmails().length > 0 && isEmailConfigured();

function sweep() {
  const now = Date.now();
  for (const [email, entry] of pending) if (entry.expiresAt <= now) pending.delete(email);
}

// Tells the sign-in page whether to offer the email option
router.get('/options', (req, res) => {
  res.json({ success: true, emailCode: isEnabled() });
});

router.post('/request-code', async (req, res, next) => {
  try {
    if (!isEnabled()) {
      return res.status(503).json({ success: false, message: 'Email sign-in is not set up. Use the admin key.' });
    }
    const email = normalizeEmail(req.body?.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
    }

    // Same answer whether or not the address is allowed, so the list cannot be guessed
    const reply = () => res.json({
      success: true,
      message: 'If that email can sign in, a code is on its way.',
      resendAfter: RESEND_SECONDS
    });

    sweep();
    if (!allowedAdminEmails().includes(email)) return reply();

    const existing = pending.get(email);
    if (existing && Date.now() - existing.sentAt < RESEND_SECONDS * 1000) return reply();

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    pending.set(email, {
      hash: hashCode(email, code),
      expiresAt: Date.now() + CODE_MINUTES * 60 * 1000,
      sentAt: Date.now(),
      tries: 0
    });

    try {
      await sendMail({
        to: email,
        subject: `${code} is your Knektpay admin sign-in code`,
        text: `Your Knektpay admin sign-in code is ${code}. It works for ${CODE_MINUTES} minutes. If you did not try to sign in, ignore this email and tell the team.`,
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #10241c;">
            <h2 style="color: #0b4f3a; margin-bottom: 8px;">Your admin sign-in code</h2>
            <p style="margin: 0 0 16px;">Enter this code on the Knektpay admin sign-in page.</p>
            <p style="font-family: 'Courier New', monospace; font-size: 32px; font-weight: bold; letter-spacing: 8px; background: #e4f0e9; color: #0b4f3a; padding: 16px; border-radius: 10px; text-align: center; margin: 0 0 16px;">${code}</p>
            <p style="margin: 0 0 8px;">It works for ${CODE_MINUTES} minutes and only once.</p>
            <p style="color: #4f6259; font-size: 13px;">If you did not try to sign in, ignore this email and tell the team. Never share this code.</p>
          </div>`
      });
      console.log(`Admin sign-in code sent to ${email}`);
    } catch (err) {
      pending.delete(email);
      console.error('Admin sign-in code could not be sent:', err.message);
      return res.status(502).json({ success: false, message: 'The code could not be sent. Try again, or use the admin key.' });
    }
    return reply();
  } catch (err) {
    return next(err);
  }
});

router.post('/verify-code', (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const code = String(req.body?.code || '').replace(/\D/g, '');
  sweep();
  const entry = pending.get(email);

  if (!entry) {
    return res.status(400).json({ success: false, message: 'That code has expired or was not sent. Ask for a new one.' });
  }
  if (code.length !== 6) {
    return res.status(400).json({ success: false, message: 'Enter the 6-digit code from the email.' });
  }

  entry.tries += 1;
  if (!crypto.timingSafeEqual(entry.hash, hashCode(email, code))) {
    const left = MAX_TRIES - entry.tries;
    if (left <= 0) {
      pending.delete(email);
      return res.status(400).json({ success: false, message: 'Too many wrong codes. Ask for a new one.' });
    }
    return res.status(400).json({ success: false, message: `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` });
  }

  pending.delete(email);
  const { token, expiresAt } = createSessionToken(email);
  console.log(`Admin signed in with an emailed code: ${email}`);
  return res.json({ success: true, token, email, expiresAt });
});

module.exports = router;

const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { MongoStudent, MongoCardRequest } = require('../models/mongoModels');

// Read-only lookups for the Knektpay WhatsApp support bot (runs on the office Raspberry Pi).
// The bot sends the WhatsApp number a message came from; WhatsApp has already verified
// that the sender owns that number, so it is enough to find that student's own requests.
// Card numbers, CVVs and payment secrets are never returned.

const DIAL_CODES = { GH: '233', NG: '234' };

// Constant-time compare so the key cannot be guessed byte by byte
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function requireBotKey(req, res, next) {
  const expected = process.env.BOT_API_KEY;
  if (!expected) {
    return res.status(503).json({ success: false, message: 'Bot access is not configured' });
  }
  if (!safeEqual(req.headers['x-bot-key'] || '', expected)) {
    return res.status(403).json({ success: false, message: 'Unauthorized' });
  }
  return next();
}

// Phone numbers are stored as students typed them ("024 123 4567", "+233241234567", ...).
// Turn one into international digits ("233241234567") using the student's country.
function toInternational(raw, countryCode = 'GH') {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  const dial = DIAL_CODES[String(countryCode || 'GH').toUpperCase()] || DIAL_CODES.GH;
  if (digits.startsWith('0')) return dial + digits.slice(1);
  if (Object.values(DIAL_CODES).some((code) => digits.startsWith(code))) return digits;
  return dial + digits;
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function findStudentsByWhatsApp(waId) {
  const target = String(waId || '').replace(/\D/g, '');
  if (target.length < 9 || target.length > 15) return [];
  // Narrow by the last 9 digits (stored formats differ), then compare exactly
  const tail = target.slice(-9);
  const loose = new RegExp(tail.split('').map(escapeRegex).join('\\D*') + '\\D*$');
  const candidates = await MongoStudent.find({
    status: { $ne: 'deleted' },
    $or: [{ phone: loose }, { whatsappNumber: loose }]
  }).select('name phone whatsappNumber countryCode').lean();
  return candidates.filter((s) =>
    toInternational(s.phone, s.countryCode) === target ||
    toInternational(s.whatsappNumber, s.countryCode) === target);
}

function publicRequest(r) {
  return {
    reference: r.requestToken || null,
    amountUSD: r.amount,
    totalLocal: r.amountLocal ?? r.totalPaidGHS ?? null,
    currency: r.currency || 'GHS',
    status: r.status,
    paymentStatus: r.paymentStatus,
    cardIssued: Boolean(r.assignedAt),
    cardExpiresAt: r.expiresAt || null,
    refundStatus: r.refundStatus || 'none',
    createdAt: r.createdAt,
    paidAt: r.paidAt || null
  };
}

// GET /api/bot/requests?phone=233241234567
router.get('/requests', requireBotKey, async (req, res, next) => {
  try {
    const students = await findStudentsByWhatsApp(req.query.phone);
    if (students.length === 0) {
      return res.json({ success: true, found: false, message: 'No Knektpay account uses this number' });
    }
    if (students.length > 1) {
      // Two accounts share the number: do not guess which student is asking
      return res.json({ success: true, found: false, message: 'More than one account uses this number; staff must help' });
    }
    const student = students[0];
    const requests = await MongoCardRequest.find({ studentId: student._id })
      .sort({ createdAt: -1 })
      .limit(3)
      .lean();
    return res.json({
      success: true,
      found: true,
      student: { firstName: String(student.name || '').trim().split(/\s+/)[0] || null },
      requests: requests.map(publicRequest)
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
module.exports.toInternational = toInternational;

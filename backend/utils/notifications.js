// Text messages to students. Never put a full card number, expiry or CVV in a message.
const africasTalkingService = require('./africasTalkingService');

const DIAL_CODES = { GH: '233', NG: '234' };

/** Turn a locally written number (024 000 0000) into international form (+233240000000) */
function toInternational(phone, country) {
  const raw = String(phone || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 9) return null;
  if (raw.startsWith('+')) return `+${digits}`;
  const code = DIAL_CODES[String(country || 'GH').toUpperCase()] || DIAL_CODES.GH;
  if (digits.startsWith(code) && digits.length >= 12) return `+${digits}`;
  return `+${code}${digits.replace(/^0/, '')}`;
}

function cardReadyMessage(request, now = Date.now()) {
  const last4 = String(request.virtualCardNumber || '').replace(/\D/g, '').slice(-4);
  const hours = request.expiresAt ? Math.max(1, Math.round((new Date(request.expiresAt).getTime() - now) / 3600000)) : null;
  const base = (process.env.FRONTEND_URL || 'https://byupay.vercel.app').replace(/\/$/, '');
  const expiry = hours ? ` Use it within ${hours} hour${hours === 1 ? '' : 's'}.` : '';
  return `Knektpay: your USD card ending ${last4} is ready.${expiry} Open ${base}/track/${request.requestToken}`;
}

/** Tell the student their card is ready. A failed message must never undo or block the card. */
async function notifyCardReady(student, request) {
  try {
    const toPhone = toInternational(student?.phone, request.country || student?.countryCode);
    if (!toPhone) return { success: false, error: 'No usable phone number' };
    return await africasTalkingService.sendSmsNotification({ toPhone, message: cardReadyMessage(request) });
  } catch (error) {
    console.error('Could not send the card-ready SMS:', error.message);
    return { success: false, error: error.message };
  }
}

module.exports = { notifyCardReady, cardReadyMessage, toInternational };

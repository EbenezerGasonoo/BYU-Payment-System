const webpush = require('web-push');
const { MongoPushSubscription } = require('../models/mongoModels');

// Push notifications to admins' phones and browsers (Web Push with VAPID keys).
// Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY on the server; VAPID_SUBJECT is optional (mailto: or https: URL).
// Generate a pair with: npx web-push generate-vapid-keys

const TOPICS = ['chat', 'payments'];
const PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const SUBJECT = process.env.VAPID_SUBJECT
  || `mailto:${process.env.EMAIL_FROM || process.env.ADMIN_EMAIL || 'support@knektpay.com'}`;

let ready = false;
if (PUBLIC_KEY && PRIVATE_KEY) {
  try {
    webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);
    ready = true;
  } catch (err) {
    console.error('❌ Push notifications are off: the VAPID settings are not valid:', err.message);
  }
} else {
  console.warn('⚠️  Push notifications are off: set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY to turn them on.');
}

const isPushReady = () => ready;
const publicKey = () => (ready ? PUBLIC_KEY : null);

const clip = (text, max) => {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

async function sendTo(sub, payload) {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: sub.keys },
      JSON.stringify(payload),
      { TTL: 60 * 60, urgency: 'high' }
    );
    await MongoPushSubscription.updateOne({ _id: sub._id }, { $set: { lastSentAt: new Date() } });
    return true;
  } catch (err) {
    // 404/410: the phone unsubscribed or the app was removed. Forget it.
    if (err.statusCode === 404 || err.statusCode === 410) {
      await MongoPushSubscription.deleteOne({ _id: sub._id });
    } else {
      console.error('Push failed:', err.statusCode || '', err.body || err.message);
    }
    return false;
  }
}

/**
 * Notify every admin device that wants this topic.
 * payload: { title, body, url, tag }. Never throws; push must not break the caller.
 */
async function notifyAdmins(topic, payload) {
  if (!ready || !TOPICS.includes(topic)) return 0;
  try {
    const subs = await MongoPushSubscription.find({ [`topics.${topic}`]: { $ne: false } }).lean();
    const message = {
      title: clip(payload.title, 80),
      body: clip(payload.body, 160),
      url: payload.url || '/admin',
      tag: payload.tag || topic
    };
    const results = await Promise.all(subs.map((s) => sendTo(s, message)));
    return results.filter(Boolean).length;
  } catch (err) {
    console.error('Push notify failed:', err.message);
    return 0;
  }
}

module.exports = { TOPICS, isPushReady, publicKey, notifyAdmins, sendTo, clip };

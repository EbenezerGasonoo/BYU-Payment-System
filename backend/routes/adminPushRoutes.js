const express = require('express');
const { verifyAdminKey } = require('../middleware/adminAuth');
const { MongoPushSubscription } = require('../models/mongoModels');
const { TOPICS, isPushReady, publicKey, sendTo } = require('../utils/push');

// Admin phones and browsers that want push notifications. Admin only.
const router = express.Router();
router.use(verifyAdminKey);

const validEndpoint = (value) => typeof value === 'string' && /^https:\/\/\S{10,2000}$/.test(value);

const cleanTopics = (input = {}) => {
  const topics = {};
  TOPICS.forEach((t) => { if (typeof input[t] === 'boolean') topics[t] = input[t]; });
  return topics;
};

const view = (sub) => (sub ? { subscribed: true, label: sub.label, topics: { chat: sub.topics?.chat !== false, payments: sub.topics?.payments !== false } } : { subscribed: false });

// Is push set up, and the key a browser needs to subscribe
router.get('/config', (req, res) => {
  res.json({ success: true, enabled: isPushReady(), publicKey: publicKey(), topics: TOPICS });
});

// This device's state
router.post('/status', async (req, res, next) => {
  try {
    const { endpoint } = req.body || {};
    if (!validEndpoint(endpoint)) return res.json({ success: true, ...view(null) });
    const sub = await MongoPushSubscription.findOne({ endpoint }).lean();
    return res.json({ success: true, ...view(sub) });
  } catch (err) { return next(err); }
});

router.post('/subscribe', async (req, res, next) => {
  try {
    if (!isPushReady()) return res.status(503).json({ success: false, message: 'Push notifications are not set up on the server yet.' });
    const { subscription, label, topics } = req.body || {};
    const endpoint = subscription?.endpoint;
    const keys = subscription?.keys || {};
    if (!validEndpoint(endpoint) || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') {
      return res.status(400).json({ success: false, message: 'This browser sent an invalid subscription.' });
    }
    const t = cleanTopics(topics);
    const sub = await MongoPushSubscription.findOneAndUpdate(
      { endpoint },
      {
        $set: {
          endpoint,
          keys: { p256dh: keys.p256dh.slice(0, 200), auth: keys.auth.slice(0, 100) },
          label: String(label || '').slice(0, 60) || null,
          adminEmail: req.admin?.email || null,
          ...Object.fromEntries(Object.entries(t).map(([k, v]) => [`topics.${k}`, v]))
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    return res.json({ success: true, ...view(sub) });
  } catch (err) { return next(err); }
});

router.post('/topics', async (req, res, next) => {
  try {
    const { endpoint, topics } = req.body || {};
    if (!validEndpoint(endpoint)) return res.status(400).json({ success: false, message: 'Unknown device.' });
    const t = cleanTopics(topics);
    const sub = await MongoPushSubscription.findOneAndUpdate(
      { endpoint },
      { $set: Object.fromEntries(Object.entries(t).map(([k, v]) => [`topics.${k}`, v])) },
      { new: true }
    ).lean();
    if (!sub) return res.status(404).json({ success: false, message: 'This device is not signed up for notifications.' });
    return res.json({ success: true, ...view(sub) });
  } catch (err) { return next(err); }
});

router.post('/unsubscribe', async (req, res, next) => {
  try {
    const { endpoint } = req.body || {};
    if (validEndpoint(endpoint)) await MongoPushSubscription.deleteOne({ endpoint });
    return res.json({ success: true, subscribed: false });
  } catch (err) { return next(err); }
});

router.post('/test', async (req, res, next) => {
  try {
    const { endpoint } = req.body || {};
    if (!isPushReady()) return res.status(503).json({ success: false, message: 'Push notifications are not set up on the server yet.' });
    const sub = validEndpoint(endpoint) ? await MongoPushSubscription.findOne({ endpoint }).lean() : null;
    if (!sub) return res.status(404).json({ success: false, message: 'This device is not signed up for notifications.' });
    const ok = await sendTo(sub, { title: 'Knektpay admin', body: 'Notifications work on this device.', url: '/admin', tag: 'test' });
    if (!ok) return res.status(502).json({ success: false, message: 'The test could not be delivered. Turn notifications off and on again.' });
    return res.json({ success: true });
  } catch (err) { return next(err); }
});

module.exports = router;

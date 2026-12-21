const { MongoChatMessage } = require('../models/mongoModels');

// Storage for live chat. Kept apart from the socket code so it can be swapped in tests.

const HISTORY_LIMIT = 100;
const INBOX_LIMIT = 200;

const toDto = (m) => ({
  id: String(m._id),
  sessionId: m.sessionId,
  sender: m.sender === 'admin' ? 'admin' : 'user',
  senderName: m.senderName || (m.sender === 'admin' ? 'Knektpay support' : null),
  byuId: m.byuId || null,
  message: m.message,
  createdAt: m.createdAt
});

async function saveMessage({ sessionId, sender, senderName, byuId, message }) {
  const doc = await MongoChatMessage.create({
    sessionId,
    sender,
    senderName,
    byuId: byuId || null,
    message,
    ...(sender === 'user' ? { readByAdmin: false } : {})
  });
  return toDto(doc.toObject());
}

// The latest messages of one conversation, oldest first
async function history(sessionId, limit = HISTORY_LIMIT) {
  const rows = await MongoChatMessage.find({ sessionId }).sort({ createdAt: -1 }).limit(limit).lean();
  return rows.reverse().map(toDto);
}

// One row per conversation, newest activity first
async function conversations(limit = INBOX_LIMIT) {
  const rows = await MongoChatMessage.aggregate([
    { $match: { sessionId: { $type: 'string' } } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$sessionId',
        lastMessage: { $first: '$message' },
        lastSender: { $first: '$sender' },
        lastAt: { $first: '$createdAt' },
        startedAt: { $last: '$createdAt' },
        unread: { $sum: { $cond: [{ $eq: ['$readByAdmin', false] }, 1, 0] } },
        names: { $push: { $cond: [{ $ne: ['$sender', 'admin'] }, '$senderName', null] } },
        byuId: { $max: '$byuId' }
      }
    },
    { $sort: { lastAt: -1 } },
    { $limit: limit }
  ]);
  return rows.map((r) => ({
    sessionId: r._id,
    name: r.names.find(Boolean) || null,
    byuId: r.byuId || null,
    lastMessage: r.lastMessage,
    lastSender: r.lastSender === 'admin' ? 'admin' : 'user',
    lastAt: r.lastAt,
    startedAt: r.startedAt,
    unread: r.unread
  }));
}

async function markRead(sessionId) {
  await MongoChatMessage.updateMany({ sessionId, readByAdmin: false }, { $set: { readByAdmin: true } });
}

module.exports = { saveMessage, history, conversations, markRead };

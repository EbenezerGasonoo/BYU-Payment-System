const store = require('./chatStore');
const { isValidAdminKey } = require('../middleware/adminAuth');
const { studentFromToken } = require('../utils/studentAuth');
const { notifyAdmins } = require('../utils/push');

// Live chat between students and Knektpay support.
//
// Students: each browser keeps one long random conversation id (chat_<uuid>), which works as its secret.
//   A student socket can only read and write its own conversation.
// Admins: prove the admin key (or an emailed-code session), join the "admins" room, and see every
//   conversation in an inbox. Admin sockets never join conversation rooms, so conversations can't mix.

const MAX_MESSAGE_LENGTH = 2000;
const STUDENT_SESSION = /^chat_[A-Za-z0-9-]{20,64}$/;
const ANY_SESSION = /^[\w.-]{1,100}$/; // admins can also open conversations from the old widget
const SUPPORT_NAME = 'Knektpay support';
const RATE_WINDOW_MS = 10 * 1000;
const RATE_MAX = 8;

const cleanName = (value) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 60);

function registerChat(io) {
  // sessionId -> number of open student tabs, for the inbox's online dots
  const studentTabs = new Map();

  const adminCount = () => io.sockets.adapter.rooms.get('admins')?.size || 0;
  const sendSupportStatus = (target = io.to('students')) => target.emit('support-status', { online: adminCount() > 0 });

  const tooFast = (socket) => {
    const now = Date.now();
    const recent = (socket.data.sent || []).filter((t) => now - t < RATE_WINDOW_MS);
    recent.push(now);
    socket.data.sent = recent;
    return recent.length > RATE_MAX;
  };

  io.on('connection', (socket) => {
    socket.data = {};

    // ── Students ──
    socket.on('student:join', async ({ sessionId, name, token } = {}) => {
      if (socket.data.role) return;
      if (typeof sessionId !== 'string' || !STUDENT_SESSION.test(sessionId)) {
        socket.emit('chat-error', 'This chat could not start. Reload the page and try again.');
        return;
      }
      let student = null;
      try {
        student = token ? await studentFromToken(token) : null;
      } catch (err) {
        console.error('Chat sign-in check failed:', err.message);
      }
      Object.assign(socket.data, {
        role: 'student',
        sessionId,
        name: student?.name || cleanName(name) || null,
        byuId: student?.byuId || null,
        signedIn: Boolean(student)
      });
      socket.join(sessionId);
      socket.join('students');

      const tabs = (studentTabs.get(sessionId) || 0) + 1;
      studentTabs.set(sessionId, tabs);
      if (tabs === 1) io.to('admins').emit('presence', { sessionId, online: true });

      socket.emit('joined', { name: socket.data.name, signedIn: socket.data.signedIn });
      sendSupportStatus(socket);
      try {
        socket.emit('history', await store.history(sessionId));
      } catch (err) {
        console.error('Chat history failed:', err.message);
        socket.emit('history', []);
      }
    });

    // A guest tells us their name before writing
    socket.on('student:set-name', ({ name } = {}) => {
      if (socket.data.role !== 'student' || socket.data.signedIn) return;
      socket.data.name = cleanName(name) || null;
    });

    // ── Admins ──
    socket.on('admin:join', async ({ adminKey } = {}) => {
      if (!isValidAdminKey(adminKey)) {
        socket.emit('chat-error', 'Not authorized');
        return;
      }
      socket.data.role = 'admin';
      socket.join('admins');
      sendSupportStatus();
      try {
        socket.emit('conversations', {
          items: await store.conversations(),
          online: Array.from(studentTabs.keys())
        });
      } catch (err) {
        console.error('Chat inbox failed:', err.message);
        socket.emit('chat-error', 'Conversations could not be loaded.');
      }
    });

    socket.on('admin:open', async ({ sessionId } = {}, ack) => {
      if (socket.data.role !== 'admin' || typeof sessionId !== 'string' || !ANY_SESSION.test(sessionId)) return;
      try {
        const messages = await store.history(sessionId);
        await store.markRead(sessionId);
        io.to('admins').emit('conversation-read', { sessionId });
        if (typeof ack === 'function') ack({ ok: true, messages });
      } catch (err) {
        console.error('Chat open failed:', err.message);
        if (typeof ack === 'function') ack({ ok: false, error: 'This conversation could not be loaded.' });
      }
    });

    // The admin has the conversation open while new messages arrive
    socket.on('admin:read', async ({ sessionId } = {}) => {
      if (socket.data.role !== 'admin' || typeof sessionId !== 'string' || !ANY_SESSION.test(sessionId)) return;
      try {
        await store.markRead(sessionId);
        io.to('admins').emit('conversation-read', { sessionId });
      } catch (err) {
        console.error('Chat mark-read failed:', err.message);
      }
    });

    // ── Both ──
    socket.on('message', async ({ sessionId, text } = {}, ack) => {
      const reply = (res) => { if (typeof ack === 'function') ack(res); };
      const { role } = socket.data;
      const message = typeof text === 'string' ? text.trim() : '';

      if (!role) return reply({ ok: false, error: 'Not connected to a chat yet.' });
      if (!message) return reply({ ok: false, error: 'Write a message first.' });
      if (message.length > MAX_MESSAGE_LENGTH) return reply({ ok: false, error: `Keep it under ${MAX_MESSAGE_LENGTH} characters.` });
      if (tooFast(socket)) return reply({ ok: false, error: 'You are sending messages too fast. Wait a moment.' });

      const target = role === 'student' ? socket.data.sessionId : sessionId;
      if (typeof target !== 'string' || !ANY_SESSION.test(target)) return reply({ ok: false, error: 'Unknown conversation.' });

      try {
        const saved = await store.saveMessage(role === 'student'
          ? { sessionId: target, sender: 'user', senderName: socket.data.name, byuId: socket.data.byuId, message }
          : { sessionId: target, sender: 'admin', senderName: SUPPORT_NAME, message });
        io.to(target).emit('message', saved);
        io.to('admins').emit('message', saved);
        reply({ ok: true, message: saved });
        if (role === 'student') {
          // Phones get a push; the admin app skips showing it when it is already open on screen
          notifyAdmins('chat', {
            title: `${socket.data.name || 'A student'} on live chat`,
            body: message,
            url: `/admin?tab=chat&c=${encodeURIComponent(target)}`,
            tag: `chat-${target}`
          });
        }
      } catch (err) {
        console.error('Chat message failed:', err.message);
        reply({ ok: false, error: 'The message could not be sent. Try again.' });
      }
    });

    socket.on('typing', ({ sessionId, typing } = {}) => {
      if (socket.data.role === 'student') {
        io.to('admins').emit('typing', { sessionId: socket.data.sessionId, typing: Boolean(typing), from: 'user' });
      } else if (socket.data.role === 'admin' && typeof sessionId === 'string' && ANY_SESSION.test(sessionId)) {
        io.to(sessionId).emit('typing', { sessionId, typing: Boolean(typing), from: 'admin' });
      }
    });

    socket.on('disconnect', () => {
      if (socket.data.role === 'admin') {
        sendSupportStatus();
      } else if (socket.data.role === 'student') {
        const { sessionId } = socket.data;
        const tabs = (studentTabs.get(sessionId) || 1) - 1;
        if (tabs <= 0) {
          studentTabs.delete(sessionId);
          io.to('admins').emit('presence', { sessionId, online: false });
        } else {
          studentTabs.set(sessionId, tabs);
        }
      }
    });
  });
}

module.exports = { registerChat };

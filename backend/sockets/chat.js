const { ChatMessage } = require('../models');
const { isValidAdminKey } = require('../middleware/adminAuth');

const MAX_MESSAGE_LENGTH = 2000;

// Live chat: students talk to support; only sockets that proved the admin key act as admins
function registerChat(io) {
  const activeSessions = new Map(); // sessionId -> socket.id
  const adminSockets = new Set();

  const notifyAdmins = (event, payload) => {
    adminSockets.forEach((id) => io.to(id).emit(event, payload));
  };

  io.on('connection', (socket) => {
    socket.on('join-chat', async ({ sessionId, userName, isAdmin, adminKey } = {}) => {
      if (!sessionId || typeof sessionId !== 'string') return;

      if (isAdmin) {
        if (!isValidAdminKey(adminKey)) {
          socket.emit('message-error', 'Not authorized');
          return;
        }
        adminSockets.add(socket.id);
      } else {
        activeSessions.set(sessionId, socket.id);
        notifyAdmins('new-chat-session', { sessionId, userName });
      }

      socket.join(sessionId);

      try {
        const messages = await ChatMessage.findAll({
          where: { sessionId },
          order: [['createdAt', 'ASC']],
          limit: 50
        });
        socket.emit('previous-messages', messages);
      } catch (error) {
        console.error('Error loading chat history:', error.message);
        socket.emit('previous-messages', []);
      }
    });

    socket.on('send-message', async (data = {}) => {
      try {
        const { sessionId, senderName } = data;
        const message = typeof data.message === 'string' ? data.message.trim() : '';
        // Only an authenticated admin socket may speak as the admin
        const sender = adminSockets.has(socket.id) ? 'admin' : 'user';

        if (!sessionId || !message || message.length > MAX_MESSAGE_LENGTH) {
          socket.emit('message-error', 'Invalid message');
          return;
        }

        const chatMessage = await ChatMessage.create({
          sessionId,
          sender,
          senderName: String(senderName || (sender === 'admin' ? 'Admin' : 'Student')).slice(0, 80),
          message
        });

        io.to(sessionId).emit('new-message', chatMessage);
        if (sender === 'user') {
          notifyAdmins('new-user-message', { sessionId, senderName, message: chatMessage });
        }
      } catch (error) {
        console.error('Error saving message:', error.message);
        socket.emit('message-error', 'Failed to send message');
      }
    });

    socket.on('get-active-chats', () => {
      if (!adminSockets.has(socket.id)) return;
      socket.emit('active-chats', Array.from(activeSessions.keys()));
    });

    socket.on('typing', ({ sessionId, userName, isTyping } = {}) => {
      if (sessionId) socket.to(sessionId).emit('user-typing', { userName, isTyping });
    });

    socket.on('disconnect', () => {
      adminSockets.delete(socket.id);
      for (const [sessionId, socketId] of activeSessions.entries()) {
        if (socketId === socket.id) {
          activeSessions.delete(sessionId);
          break;
        }
      }
    });
  });
}

module.exports = { registerChat };

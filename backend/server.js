require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const { connectMongoDB, isMongoConnected } = require('./config/mongodb');
const { isAllowedOrigin } = require('./middleware/security');
const { startCardExpiryJob } = require('./utils/cronJobs');
const { registerChat } = require('./sockets/chat');
const { createApp } = require('./app');

const PORT = process.env.PORT || 3000;
const app = createApp();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
    methods: ['GET', 'POST']
  }
});
registerChat(io);

async function start() {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '0.0.0.0', resolve);
  });
  console.log(`Server listening on port ${PORT} (${process.env.NODE_ENV || 'development'})`);
  console.log(`Admin key: ${process.env.ADMIN_KEY ? 'set' : 'NOT SET, admin routes are locked'}`);
  console.log(`Email: ${process.env.BREVO_API_KEY || process.env.EMAIL_USER ? 'configured' : 'not configured'}`);

  await connectMongoDB();
  if (isMongoConnected()) {
    console.log('Database: connected');
    startCardExpiryJob();
  } else {
    console.warn('Database: NOT connected (set MONGODB_URI). Cron jobs not started.');
  }
}

// Stop taking requests and let in-flight ones finish when the host restarts us
function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => console.error('Unhandled rejection:', reason));
process.on('uncaughtException', (err) => console.error('Uncaught exception:', err));

start().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});

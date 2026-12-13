const { PORT, HOST = '0.0.0.0', SEED_ON_EMPTY, validateEnv } = require('./config/env');
const { connectToMongoDB, disconnectFromMongoDB } = require('./config/db');
const { seedDatabaseIfEmpty } = require('./config/seed');
const app = require('./app');

let server;

async function startServer() {
  try {
    validateEnv();
    await connectToMongoDB();

    if (SEED_ON_EMPTY) {
      await seedDatabaseIfEmpty();
    }

    server = app.listen(PORT, HOST, () => {
      console.log(`[Server] Employura API & frontend running at http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('[Startup] Failed to start Employura server:', err.message);
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(`[Server] Received ${signal}, shutting down...`);
  if (server) {
    await new Promise(resolve => server.close(resolve));
  }
  await disconnectFromMongoDB();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();

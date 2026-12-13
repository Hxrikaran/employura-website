/**
 * MongoDB Atlas / MongoDB connection setup via Mongoose (CommonJS).
 * Reads MONGO_URI from backend/.env so credentials are never hard-coded.
 */
const mongoose = require('mongoose');
const { MONGO_URI } = require('./env');

async function connectToMongoDB() {
  if (!MONGO_URI) {
    throw new Error('MONGO_URI environment variable is not set.');
  }
  if (MONGO_URI.includes('<db_password>')) {
    throw new Error('Replace <db_password> in backend/.env MONGO_URI with your MongoDB Atlas password.');
  }
  const credsPart = (MONGO_URI.split('://')[1] || '').split('@')[0] || '';
  const passPart = credsPart.split(':').slice(1).join(':');
  if (passPart.startsWith('<') && passPart.endsWith('>')) {
    throw new Error('Remove the < and > angle brackets around your password in backend/.env MONGO_URI.');
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(MONGO_URI, {
    serverSelectionTimeoutMS: 10000
  });

  console.log(`You successfully connected to MongoDB! (${mongoose.connection.name})`);
  return mongoose.connection.getClient();
}

// Call this only when your application terminates
async function disconnectFromMongoDB() {
  await mongoose.disconnect();
  console.log('[MongoDB] Disconnected cleanly.');
}

module.exports = {
  connectToMongoDB,
  disconnectFromMongoDB,
  connectDatabase: connectToMongoDB
};

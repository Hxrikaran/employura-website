/**
 * Environment configuration loader and validator.
 */
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const backendEnvPath = path.join(__dirname, '..', '..', '.env');
const rootEnvPath = path.join(__dirname, '..', '..', '..', '.env');

if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath });
} else if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
} else {
  dotenv.config({ path: backendEnvPath });
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const PORT = Number(process.env.PORT) || 3000;
const MONGO_URI = process.env.MONGO_URI || '';
const JWT_SECRET = process.env.JWT_SECRET || '';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173';
const SEED_ON_EMPTY = String(process.env.SEED_ON_EMPTY || 'true').toLowerCase() === 'true';

function validateEnv() {
  const missing = [];
  if (!MONGO_URI) missing.push('MONGO_URI');
  if (!JWT_SECRET) missing.push('JWT_SECRET');

  if (missing.length > 0) {
    const message = `Missing required environment variable(s): ${missing.join(', ')}. Copy .env.example to .env and configure them.`;
    if (NODE_ENV === 'production') {
      throw new Error(message);
    }
    console.warn(`[Config] Warning: ${message}`);
  }
}

module.exports = {
  NODE_ENV,
  PORT,
  MONGO_URI,
  JWT_SECRET: JWT_SECRET || 'dev-insecure-fallback-change-in-env',
  JWT_EXPIRES_IN,
  CORS_ORIGIN,
  SEED_ON_EMPTY,
  validateEnv
};

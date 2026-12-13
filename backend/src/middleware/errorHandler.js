const { NODE_ENV } = require('../config/env');

class AppError extends Error {
  constructor(statusCode, message, details = null) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`
  });
}

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let details = err.details || undefined;

  // Mongoose invalid ObjectId
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid identifier format for ${err.path}`;
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    const fields = Object.values(err.errors).map(e => e.message);
    message = fields[0] || 'Validation failed';
    details = fields;
  }

  // MongoDB duplicate key
  if (err.code === 11000) {
    statusCode = 409;
    const key = Object.keys(err.keyPattern || {})[0] || 'record';
    message = key === 'email'
      ? 'An account with this email already exists'
      : `Duplicate ${key} already exists`;
  }

  if (statusCode >= 500) {
    console.error('[ErrorHandler]', err);
  }

  const payload = {
    success: false,
    error: message
  };
  if (details) payload.details = details;
  if (NODE_ENV === 'development' && statusCode >= 500) {
    payload.stack = err.stack;
  }

  res.status(statusCode).json(payload);
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler
};

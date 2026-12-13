const path = require('path');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const mongoose = require('mongoose');

const { NODE_ENV, CORS_ORIGIN } = require('./config/env');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const jobRoutes = require('./routes/jobRoutes');
const companyRoutes = require('./routes/companyRoutes');
const savedJobRoutes = require('./routes/savedJobRoutes');
const applicationRoutes = require('./routes/applicationRoutes');
const profileRoutes = require('./routes/profileRoutes');
const notificationRoutes = require('./routes/notificationRoutes');

const app = express();
const FRONTEND_DIR = path.join(__dirname, '..', '..', 'frontend');

// CORS configuration from environment
const allowedOrigins = CORS_ORIGIN.split(',').map(o => o.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true
}));

app.use(morgan(NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  const readyState = mongoose.connection.readyState;
  const dbStatus = ['disconnected', 'connected', 'connecting', 'disconnecting'][readyState] || 'unknown';
  res.json({
    success: true,
    status: 'ok',
    db: dbStatus
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/saved-jobs', savedJobRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/notifications', notificationRoutes);

// Return JSON 404 for unknown API endpoints
app.use('/api', notFoundHandler);

// Frontend clean page routes
const PAGE_ROUTES = {
  '/': 'index.html',
  '/index': 'index.html',
  '/jobs': 'index.html',
  '/app': 'index.html',
  '/platform': 'index.html',
  '/login': 'login.html',
  '/signin': 'login.html',
  '/saved': 'saved.html',
  '/applications': 'applications.html',
  '/profile': 'profile.html',
  '/company': 'company.html'
};

Object.entries(PAGE_ROUTES).forEach(([routePath, fileName]) => {
  app.get(routePath, (_req, res) => {
    res.sendFile(path.join(FRONTEND_DIR, fileName));
  });
});

app.get('/favicon.ico', (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'assets', 'favicon.svg'));
});

// Static assets from frontend/
app.use(express.static(FRONTEND_DIR, {
  extensions: ['html']
}));

// Fallback 404
app.use((req, res) => {
  res.status(404).send(`404 Not Found: ${req.originalUrl}`);
});

app.use(errorHandler);

module.exports = app;

const jwt = require('jsonwebtoken');
const User = require('../models/User');
const CandidateProfile = require('../models/CandidateProfile');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config/env');
const { sanitizeString, isValidEmail } = require('../middleware/validate');
const { AppError } = require('../middleware/errorHandler');

function signToken(userId) {
  return jwt.sign({ sub: userId.toString() }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

async function register(req, res, next) {
  try {
    const name = sanitizeString(req.body.name, 100);
    const email = sanitizeString(req.body.email, 160).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      throw new AppError(400, 'Full name must be at least 2 characters');
    }
    if (!isValidEmail(email)) {
      throw new AppError(400, 'Please enter a valid email address');
    }
    if (password.length < 6) {
      throw new AppError(400, 'Password must be at least 6 characters');
    }

    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError(409, 'An account with this email already exists');
    }

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ name, email, passwordHash });

    await CandidateProfile.create({
      user: user._id,
      fullName: name,
      email
    });

    const token = signToken(user._id);
    res.status(201).json({
      success: true,
      token,
      user: user.toJSON()
    });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const email = sanitizeString(req.body.email, 160).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      throw new AppError(400, 'Valid email and password are required');
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      throw new AppError(401, 'Invalid email or password');
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      throw new AppError(401, 'Invalid email or password');
    }

    const token = signToken(user._id);
    res.json({
      success: true,
      token,
      user: user.toJSON()
    });
  } catch (err) {
    next(err);
  }
}

async function getCurrentUser(req, res) {
  res.json({
    success: true,
    user: req.user.toJSON()
  });
}

async function logout(_req, res) {
  res.json({
    success: true,
    message: 'Signed out'
  });
}

async function forgotPassword(req, res, next) {
  try {
    const email = sanitizeString(req.body.email, 160).toLowerCase();
    if (!isValidEmail(email)) {
      throw new AppError(400, 'Please provide a valid email address');
    }

    const hasMailConfig = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
    if (!hasMailConfig) {
      throw new AppError(
        501,
        'Password reset email delivery is not configured on this server (SMTP_HOST and SMTP_FROM are required in backend/.env).'
      );
    }

    res.json({
      success: true,
      message: 'If an account matches this email, password recovery instructions have been queued.'
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  getCurrentUser,
  logout,
  forgotPassword
};

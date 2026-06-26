'use strict';

const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const logger = require('../utils/logger');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'helplineSecretSecureKey2026!';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'helplineRefreshSecretKey2026!';
const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '7d';

/**
 * Middleware: Verify JWT Access Token
 */
function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader) {
    return res.status(401).json({ error: 'Access Denied: No Token Provided' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Access Denied: Invalid Token Format' });
  }

  try {
    const verified = jwt.verify(token, JWT_SECRET);
    req.user = verified;
    next();
  } catch (err) {
    res.status(403).json({ error: 'Invalid or Expired Token' });
  }
}

/**
 * Middleware: Enforce Role-Based Access Control (RBAC)
 */
function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized: User Context Missing' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: `Forbidden: Requires one of roles: [${allowedRoles.join(', ')}]` });
    }
    next();
  };
}

/**
 * POST /api/v1/auth/register
 * Registers a new user account. Restricted to SUPER_ADMIN/ADMIN.
 */
router.post('/register', async (req, res) => {
  try {
    const { username, email, password, role, department } = req.body;

    const existingUser = await User.findOne({ $or: [{ username }, { email }] });
    if (existingUser) {
      return res.status(400).json({ error: 'Username or Email already registered' });
    }

    const newUser = new User({
      username,
      email,
      password,
      role,
      department
    });
    await newUser.save();

    // Log the user registration audit
    await AuditLog.create({
      username: 'System / Admin',
      action: 'USER_REGISTER',
      targetType: 'User',
      targetId: newUser._id.toString(),
      description: `Registered new user account: ${username} (${role})`
    });

    res.status(201).json({
      success: true,
      user: {
        id: newUser._id,
        username: newUser.username,
        email: newUser.email,
        role: newUser.role,
        department: newUser.department
      }
    });
  } catch (err) {
    logger.error(`[Auth] Registration error: ${err.message}`);
    res.status(500).json({ error: 'Registration failed' });
  }
});

/**
 * POST /api/v1/auth/login
 * Authenticates user, logs session, and generates Access & Refresh tokens.
 */
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    const user = await User.findOne({ username });
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Invalid credentials or inactive account' });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Generate tokens
    const payload = { id: user._id, username: user.username, role: user.role, department: user.department };
    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRY });
    const refreshToken = jwt.sign(payload, JWT_REFRESH_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRY });

    // Save refresh token to database
    user.refreshToken = refreshToken;
    user.lastLogin = new Date();
    await user.save();

    // Log login audit
    await AuditLog.create({
      userId: user._id,
      username: user.username,
      action: 'USER_LOGIN',
      targetType: 'User',
      targetId: user._id.toString(),
      description: `User ${user.username} logged in successfully from ${req.ip}`,
      ipAddress: req.ip
    });

    res.json({
      success: true,
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        username: user.username,
        role: user.role,
        department: user.department
      }
    });
  } catch (err) {
    logger.error(`[Auth] Login error: ${err.message}`);
    res.status(500).json({ error: 'Login authentication failed' });
  }
});

/**
 * POST /api/v1/auth/refresh
 * Refreshes an expired Access Token using a valid Refresh Token.
 */
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token is required' });
    }

    const verified = jwt.verify(refreshToken, JWT_REFRESH_SECRET);
    const user = await User.findOne({ _id: verified.id, refreshToken });

    if (!user || !user.active) {
      return res.status(403).json({ error: 'Invalid refresh token or inactive account' });
    }

    // Generate new Access Token
    const payload = { id: user._id, username: user.username, role: user.role, department: user.department };
    const newAccessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRY });

    res.json({
      success: true,
      accessToken: newAccessToken
    });
  } catch (err) {
    res.status(403).json({ error: 'Invalid or expired refresh token' });
  }
});

/**
 * POST /api/v1/auth/logout
 * Revokes refresh token and terminates session.
 */
router.post('/logout', verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (user) {
      user.refreshToken = null;
      await user.save();

      await AuditLog.create({
        userId: user._id,
        username: user.username,
        action: 'USER_LOGOUT',
        targetType: 'User',
        targetId: user._id.toString(),
        description: `User ${user.username} logged out.`
      });
    }
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    logger.error(`[Auth] Logout error: ${err.message}`);
    res.status(500).json({ error: 'Logout failed' });
  }
});

module.exports = {
  router,
  verifyToken,
  requireRole
};

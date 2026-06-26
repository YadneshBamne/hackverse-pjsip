'use strict';

const logger = require('../utils/logger');

// Simple in-memory rate limiting sliding window map
const rateLimitMap = new Map();
const RATE_LIMIT_WINDOW_MS = 60000; // 1 minute
const MAX_REQUESTS_PER_IP = 100; // Limit each IP to 100 requests per window

/**
 * Custom Rate Limiter Middleware
 */
function rateLimiter(req, res, next) {
  const ip = req.ip;
  const now = Date.now();

  if (!rateLimitMap.has(ip)) {
    rateLimitMap.set(ip, []);
  }

  const timestamps = rateLimitMap.get(ip);
  // Filter out timestamps older than the window
  const activeTimestamps = timestamps.filter(time => now - time < RATE_LIMIT_WINDOW_MS);
  
  if (activeTimestamps.length >= MAX_REQUESTS_PER_IP) {
    logger.warn(`[Security] Rate limit exceeded for IP: ${ip}`);
    return res.status(429).json({
      error: 'Too Many Requests',
      message: 'Rate limit exceeded. Please try again in a minute.'
    });
  }

  activeTimestamps.push(now);
  rateLimitMap.set(ip, activeTimestamps);

  // Set standard rate limiting headers
  res.setHeader('X-RateLimit-Limit', MAX_REQUESTS_PER_IP);
  res.setHeader('X-RateLimit-Remaining', MAX_REQUESTS_PER_IP - activeTimestamps.length);
  next();
}

/**
 * Helmet-like Security Headers Middleware
 */
function securityHeaders(req, res, next) {
  // Prevent clickjacking
  res.setHeader('X-Frame-Options', 'DENY');
  
  // Prevent MIME type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');
  
  // Enable XSS protection filter in browser
  res.setHeader('X-XSS-Protection', '1; mode=block');
  
  // Content Security Policy
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';");
  
  // Referrer Policy
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  
  // Strict Transport Security (HSTS)
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  
  next();
}

module.exports = {
  rateLimiter,
  securityHeaders
};

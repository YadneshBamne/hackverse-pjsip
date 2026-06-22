// ============================================================
// services/logger.js — Winston Logger
// ============================================================
// Winston is a structured logging library. "Structured" means
// logs are JSON objects (not just plain strings), making them
// searchable and parseable by log aggregation tools.
//
// LOG LEVELS (in priority order, highest to lowest):
//   error   → Something broke (app can't continue)
//   warn    → Something suspicious (app continues)
//   info    → Normal operation milestones
//   http    → HTTP request/response logs (from Morgan)
//   verbose → Detailed diagnostic info
//   debug   → Developer debugging info
//   silly   → Extremely verbose (never used in production)
//
// We print all levels in development, but only error/warn/info
// in production to reduce log volume.
// ============================================================

'use strict';

const winston = require('winston');
const path    = require('path');

// ── Log format ────────────────────────────────────────────
// We combine multiple formatters:
//   timestamp    → adds ISO timestamp to every log entry
//   colorize     → ANSI colors in terminal (dev only)
//   printf       → custom string format for terminal
//   json         → JSON format for file logs (machine-readable)

const { combine, timestamp, colorize, printf, json, errors } = winston.format;

// Custom format for terminal output:
// [2024-06-18 15:30:45] INFO : ✅ MongoDB connected
const terminalFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  errors({ stack: true }),      // Include stack traces in error logs
  printf(({ timestamp, level, message, stack, ...meta }) => {
    // If there's extra data (meta), append it as JSON
    const metaStr = Object.keys(meta).length > 0
      ? `\n  ${JSON.stringify(meta, null, 2)}`
      : '';
    const stackStr = stack ? `\n${stack}` : '';
    return `[${timestamp}] ${level.toUpperCase().padEnd(7)}: ${message}${metaStr}${stackStr}`;
  })
);

// ── Determine log level from environment ──────────────────
// In development: log everything (debug level)
// In production: log only important things (info level)
const logLevel = process.env.LOG_LEVEL ||
  (process.env.NODE_ENV === 'production' ? 'info' : 'debug');

// ── Create the logger ─────────────────────────────────────
const logger = winston.createLogger({
  level: logLevel,

  // Default metadata added to every log entry
  defaultMeta: {
    service: 'ai-calling-agent',
    version: '1.0.0'
  },

  // Transports = where logs are sent
  transports: [
    // 1. Console transport (colored output in terminal)
    new winston.transports.Console({
      format: terminalFormat
    }),

    // 2. File transport for ALL logs (JSON format for analysis)
    new winston.transports.File({
      filename: path.join('/tmp', 'app.log'),   // /tmp inside container
      format: combine(
        timestamp(),
        errors({ stack: true }),
        json()   // Machine-readable JSON for log aggregators
      ),
      maxsize: 10 * 1024 * 1024,   // Rotate when file reaches 10MB
      maxFiles: 5,                  // Keep last 5 rotated files
      tailable: true
    }),

    // 3. Separate error log file
    new winston.transports.File({
      filename: path.join('/tmp', 'error.log'),
      level: 'error',    // Only log errors to this file
      format: combine(
        timestamp(),
        errors({ stack: true }),
        json()
      )
    })
  ],

  // Don't crash on uncaught exceptions in logger itself
  exceptionHandlers: [
    new winston.transports.Console({ format: terminalFormat })
  ],
  rejectionHandlers: [
    new winston.transports.Console({ format: terminalFormat })
  ]
});

// ── Log startup info ─────────────────────────────────────
logger.debug(`Logger initialized at level: ${logLevel}`);

module.exports = logger;

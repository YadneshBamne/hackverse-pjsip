// ============================================================
// SERVER.JS — Main Entry Point for AI Calling Agent Backend
// ============================================================
// This file orchestrates three core systems:
//   1. Express REST API     — HTTP endpoints for call management
//   2. AMI Service          — listens to Asterisk events in real-time
//   3. MongoDB Service      — persists call records
//
// STARTUP SEQUENCE:
//   1. Load environment variables
//   2. Connect to MongoDB (retry until success)
//   3. Connect to Asterisk AMI (retry until success)
//   4. Start Express HTTP server
//   5. Begin listening for AMI events
//
// ============================================================

'use strict';

// ── Load environment variables from .env ─────────────────
// MUST be first line before any other require()
// dotenv reads .env file and puts values into process.env
require('dotenv').config();

// ── Core imports ─────────────────────────────────────────
const express     = require('express');
const cors        = require('cors');
const morgan      = require('morgan');

// ── Internal services ─────────────────────────────────────
const logger        = require('./services/logger');
const connectDB     = require('./services/database');
const { createAMI } = require('./services/ami');
const { connectARI } = require('./services/ari');

// ── Routes ────────────────────────────────────────────────
const callRoutes   = require('./routes/calls');
const callRoute    = require('./routes/call');
const healthRoutes = require('./routes/health');

// ═══════════════════════════════════════════════════════════
// EXPRESS APPLICATION SETUP
// ═══════════════════════════════════════════════════════════
const app  = express();
const PORT = process.env.PORT || 3000;

// ── Middleware stack ──────────────────────────────────────
// Middleware runs on EVERY request, in order:

// 1. CORS — allow cross-origin requests (needed for browser-based frontends)
app.use(cors({
  origin: '*',       // In production: restrict to your frontend domain
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// 2. JSON body parser — parse application/json request bodies
//    Without this, req.body is undefined for JSON POSTs
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// 3. HTTP request logger (Morgan)
//    'combined' = Apache-style log format
//    We pipe it through Winston so all logs are in one place
app.use(morgan('combined', {
  stream: { write: (message) => logger.http(message.trim()) }
}));

// ── Mount Routes ──────────────────────────────────────────
// All /api/calls routes → calls.js router
app.use('/api/calls', callRoutes);

// Single call routing endpoint (Phase 1)
app.use('/api/call', callRoute);

// Health check endpoint → health.js router
// Used by Docker HEALTHCHECK and load balancers
app.use('/', healthRoutes);

// ── Global error handler ──────────────────────────────────
// Catches any error thrown by route handlers via next(err)
// MUST have 4 parameters to be recognized as error handler by Express
app.use((err, req, res, next) => {
  logger.error('Unhandled express error', {
    message: err.message,
    stack:   err.stack,
    url:     req.url,
    method:  req.method
  });
  res.status(err.status || 500).json({
    success: false,
    error:   err.message || 'Internal Server Error'
  });
});

// ── 404 handler ───────────────────────────────────────────
// Catches requests to routes that don't exist
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error:   `Route ${req.method} ${req.url} not found`
  });
});

// ═══════════════════════════════════════════════════════════
// STARTUP SEQUENCE
// ═══════════════════════════════════════════════════════════

/**
 * Main startup function.
 * Uses async/await for clean sequential initialization.
 * Any failure in a critical service causes process.exit(1)
 * so Docker restarts the container automatically.
 */
async function startServer() {
  logger.info('╔════════════════════════════════════════╗');
  logger.info('║   AI Calling Agent Backend Starting    ║');
  logger.info('╚════════════════════════════════════════╝');
  logger.info(`Node.js version: ${process.version}`);
  logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);

  // ── Step 1: Connect to MongoDB ──────────────────────────
  // connectDB() handles retry logic internally.
  // It won't return until successfully connected.
  try {
    await connectDB();
    logger.info('✅ MongoDB connected successfully');
  } catch (err) {
    logger.error('❌ FATAL: MongoDB connection failed', { error: err.message });
    process.exit(1);   // Non-zero exit code → Docker restarts container
  }

  // ── Step 2: Connect to Asterisk AMI ────────────────────
  // createAMI() returns the AMI client AND starts event listeners.
  // We store it in app.locals so routes can access it if needed.
  try {
    const amiClient = createAMI();
    app.locals.ami = amiClient;
    logger.info('✅ AMI service initialized');
  } catch (err) {
    logger.error('❌ FATAL: AMI initialization failed', { error: err.message });
    process.exit(1);
  }

  // ── Step 2.5: Connect to Asterisk REST Interface (ARI) ──
  try {
    connectARI();
    logger.info('✅ ARI service initialized');
  } catch (err) {
    logger.error('❌ FATAL: ARI initialization failed', { error: err.message });
    process.exit(1);
  }

  // ── Step 3: Start HTTP server ───────────────────────────
  const server = app.listen(PORT, '0.0.0.0', () => {
    logger.info(`✅ Express API server listening on port ${PORT}`);
    logger.info(`   → Health check: http://localhost:${PORT}/health`);
    logger.info(`   → Calls API:    http://localhost:${PORT}/api/calls`);
  });

  // ── Step 4: Graceful shutdown handlers ─────────────────
  // When Docker sends SIGTERM (docker stop) or SIGINT (Ctrl+C):
  // 1. Stop accepting new connections
  // 2. Let in-flight requests finish (with timeout)
  // 3. Close DB connection cleanly
  // 4. Exit with code 0 (success)
  const gracefulShutdown = (signal) => {
    logger.info(`📴 Received ${signal}. Starting graceful shutdown...`);

    server.close(async () => {
      logger.info('   HTTP server closed (no new connections)');

      try {
        const mongoose = require('mongoose');
        await mongoose.connection.close();
        logger.info('   MongoDB connection closed');
      } catch (err) {
        logger.error('   Error closing MongoDB', { error: err.message });
      }

      logger.info('   Shutdown complete. Goodbye!');
      process.exit(0);
    });

    // Force exit after 15 seconds if graceful shutdown hangs
    setTimeout(() => {
      logger.error('   Forced shutdown after 15s timeout');
      process.exit(1);
    }, 15000);
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT',  () => gracefulShutdown('SIGINT'));

  // ── Step 5: Handle uncaught exceptions ─────────────────
  // Catch any unhandled promise rejections or exceptions
  // to prevent silent failures.
  process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Promise Rejection', {
      reason: reason?.message || reason,
      promise: promise
    });
    // Don't exit — log and continue (depends on severity)
  });

  process.on('uncaughtException', (err) => {
    logger.error('Uncaught Exception - FATAL', {
      message: err.message,
      stack:   err.stack
    });
    process.exit(1);  // Always exit on uncaught exception
  });
}

// ── Start the server ──────────────────────────────────────
startServer();

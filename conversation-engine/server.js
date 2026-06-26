'use strict';

/**
 * server.js
 * Conversation Engine — Entry Point
 *
 * Multilingual AI conversation engine for the government helpline calling agent.
 * Orchestrates the full AI loop: transcript intake → intent detection →
 * LLM response generation → TTS synthesis → WAV path return.
 *
 * Shared constants:
 *   - Port:       4000
 *   - Ollama URL: http://llm:11434
 *   - TTS URL:    http://tts:5500
 *   - Backend:    http://backend:3000
 *   - Mongo URI:  process.env.MONGO_URI
 */

require('dotenv').config();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const morgan = require('morgan');

const logger = require('./utils/logger');
const conversationRoutes = require('./routes/conversation');
const grievanceRoutes = require('./routes/grievance');
const analyticsRoutes = require('./routes/analytics');
const outboundScheduler = require('./services/outboundScheduler');
const authRoutes = require('./routes/auth').router;
const ticketRoutes = require('./routes/ticket');
const gisRoutes = require('./routes/gis');
const monitorRoutes = require('./routes/monitor');

// ── Configuration ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 4000;
const MONGO_URI = process.env.MONGO_URI;
const MONGO_RETRY_DELAY_MS = 5000;
const MONGO_MAX_RETRIES = 10;

if (!MONGO_URI) {
  logger.error('[Server] MONGO_URI environment variable is not set. Exiting.');
  process.exit(1);
}

// ── Express app setup ─────────────────────────────────────────────────────────
const app = express();

// Trust proxy headers (Docker/reverse proxy environment)
app.set('trust proxy', 1);

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// HTTP request logging via Morgan → Winston
app.use(
  morgan('combined', {
    stream: {
      write: (message) => logger.http(message.trim()),
    },
  })
);

// ── Health endpoint ───────────────────────────────────────────────────────────
/**
 * GET /health
 * Returns service health status, MongoDB connection state, uptime, and memory.
 */
app.get('/health', (req, res) => {
  const mongoState = mongoose.connection.readyState;
  const mongoStates = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };

  res.json({
    status: 'ok',
    service: 'conversation-engine',
    version: '1.0.0',
    port: PORT,
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    mongo: {
      state: mongoStates[mongoState] || 'unknown',
      connected: mongoState === 1,
    },
    memory: {
      heapUsedMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      heapTotalMB: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
      rssMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
    },
    environment: process.env.NODE_ENV || 'development',
  });
});

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/', conversationRoutes);
app.use('/grievance', grievanceRoutes);
app.use('/analytics', analyticsRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/tickets', ticketRoutes);
app.use('/api/v1/gis', gisRoutes);
app.use('/api/v1/monitor', monitorRoutes);

// ── 404 fallback ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({
    error: 'Not Found',
    path: req.path,
    method: req.method,
  });
});

// ── Global error handler ──────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  logger.error(`[Server] Unhandled error: ${err.message}`, { stack: err.stack });
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message,
  });
});

// ── MongoDB connection with retry logic ───────────────────────────────────────
async function connectMongo(retries = MONGO_MAX_RETRIES) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await mongoose.connect(MONGO_URI, {
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
      });
      logger.info(`[Server] MongoDB connected: ${mongoose.connection.host}`);
      return;
    } catch (err) {
      logger.warn(
        `[Server] MongoDB connection attempt ${attempt}/${retries} failed: ${err.message}`
      );
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, MONGO_RETRY_DELAY_MS));
      } else {
        logger.error('[Server] MongoDB connection failed after max retries. Exiting.');
        process.exit(1);
      }
    }
  }
}

// ── Mongoose event listeners ──────────────────────────────────────────────────
mongoose.connection.on('disconnected', () => {
  logger.warn('[Server] MongoDB disconnected. Attempting to reconnect...');
});
mongoose.connection.on('reconnected', () => {
  logger.info('[Server] MongoDB reconnected.');
});
mongoose.connection.on('error', (err) => {
  logger.error(`[Server] MongoDB error: ${err.message}`);
});

// ── Start server ──────────────────────────────────────────────────────────────
async function start() {
  logger.info('[Server] Starting Conversation Engine...');

  await connectMongo();
  outboundScheduler.startScheduler();

  const websocket = require('./services/websocket');
  const server = app.listen(PORT, () => {
    logger.info(`[Server] ✅ Conversation Engine listening on port ${PORT}`);
    logger.info(`[Server] Health check: http://localhost:${PORT}/health`);
  });

  websocket.init(server);

  // ── Warm up Ollama model (background, non-blocking) ─────────────────────────
  // Pre-loads the LLM into memory so the first real caller doesn't face an 8-9s cold start.
  const axios = require('axios');
  const ollamaModel = process.env.OLLAMA_MODEL || 'qwen2.5:0.5b';
  setImmediate(async () => {
    try {
      logger.info(`[Server] Warming up Ollama model '${ollamaModel}'…`);
      await axios.post(
        'http://llm:11434/api/generate',
        { model: ollamaModel, prompt: 'Hi', stream: false, options: { num_predict: 1 } },
        { timeout: 60000 }
      );
      logger.info(`[Server] Ollama model '${ollamaModel}' is warm and ready.`);
    } catch (err) {
      logger.warn(`[Server] Ollama warmup failed (non-fatal): ${err.message}`);
    }
  });

  // ── Graceful shutdown ───────────────────────────────────────────────────────
  const shutdown = async (signal) => {
    logger.info(`[Server] ${signal} received — shutting down gracefully...`);
    outboundScheduler.stopScheduler();
    server.close(async () => {
      try {
        await mongoose.connection.close();
        logger.info('[Server] MongoDB connection closed.');
      } catch (err) {
        logger.error(`[Server] Error closing MongoDB: ${err.message}`);
      }
      logger.info('[Server] Server shut down.');
      process.exit(0);
    });

    // Force exit if graceful shutdown takes too long
    setTimeout(() => {
      logger.error('[Server] Graceful shutdown timed out — forcing exit.');
      process.exit(1);
    }, 15000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  // Handle unhandled rejections
  process.on('unhandledRejection', (reason, promise) => {
    logger.error(`[Server] Unhandled rejection at: ${promise} — reason: ${reason}`);
  });

  process.on('uncaughtException', (err) => {
    logger.error(`[Server] Uncaught exception: ${err.message}`, { stack: err.stack });
    process.exit(1);
  });
}

start();

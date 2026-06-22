// ============================================================
// services/database.js — MongoDB Connection Service
// ============================================================
// Handles:
//   1. Initial connection with retry logic
//   2. Connection event monitoring
//   3. Graceful reconnection on disconnect
//   4. Proper shutdown
//
// WHY RETRY LOGIC?
//   In Docker, the "depends_on: condition: service_healthy"
//   in docker-compose waits for MongoDB's health check to pass.
//   However, there's a window between "health check passes" and
//   "MongoDB is fully ready for application connections".
//   Retry logic bridges this window.
// ============================================================

'use strict';

const mongoose = require('mongoose');
const logger   = require('./logger');

// ── Connection options ────────────────────────────────────
// Mongoose 7+ uses a new connection options API.
// These settings ensure robust connections in Docker.
const MONGOOSE_OPTIONS = {
  // Server selection timeout: how long to wait when picking
  // which MongoDB server to connect to (relevant for replica sets)
  serverSelectionTimeoutMS: 10000,   // 10 seconds

  // Socket timeout: how long to wait for a response to a query
  socketTimeoutMS: 45000,            // 45 seconds

  // Connection pool: how many simultaneous MongoDB connections
  // to maintain. Each connection handles one operation at a time.
  maxPoolSize: 10,                   // Up to 10 concurrent connections
  minPoolSize: 2,                    // Keep 2 connections warm (reduces latency)

  // Heartbeat frequency: how often Mongoose checks server health
  heartbeatFrequencyMS: 10000,       // Every 10 seconds

  // Family: force IPv4 (avoids IPv6 issues in Docker)
  family: 4
};

// ── Retry configuration ───────────────────────────────────
const MAX_RETRIES    = 10;     // Maximum connection attempts
const RETRY_INTERVAL = 3000;  // Wait 3 seconds between retries

/**
 * connectDB() — Connect to MongoDB with retry logic.
 *
 * This function:
 *   1. Attempts to connect to MongoDB
 *   2. On failure, waits RETRY_INTERVAL ms and retries
 *   3. After MAX_RETRIES failures, throws an error
 *   4. On success, sets up event listeners for monitoring
 *
 * @returns {Promise<void>} Resolves when connected
 * @throws  {Error} After MAX_RETRIES failed attempts
 */
async function connectDB() {
  const uri = process.env.MONGO_URI;

  if (!uri) {
    throw new Error('MONGO_URI environment variable is not set');
  }

  // Log URI with password masked for security
  const maskedUri = uri.replace(/:([^@]+)@/, ':****@');
  logger.info(`Connecting to MongoDB: ${maskedUri}`);

  let attempt = 0;
  let lastError;

  while (attempt < MAX_RETRIES) {
    attempt++;
    logger.debug(`MongoDB connection attempt ${attempt}/${MAX_RETRIES}`);

    try {
      // mongoose.connect() returns a promise
      await mongoose.connect(uri, MONGOOSE_OPTIONS);

      // ── Set up connection event listeners ─────────────────
      // These fire AFTER initial connection succeeds

      mongoose.connection.on('connected', () => {
        logger.info('🟢 MongoDB: Connected');
        logger.info(`   Database: ${mongoose.connection.name}`);
        logger.info(`   Host:     ${mongoose.connection.host}:${mongoose.connection.port}`);
      });

      mongoose.connection.on('disconnected', () => {
        logger.warn('🔴 MongoDB: Disconnected');
        // Mongoose auto-reconnects by default
      });

      mongoose.connection.on('reconnected', () => {
        logger.info('🟡 MongoDB: Reconnected');
      });

      mongoose.connection.on('error', (err) => {
        logger.error('❌ MongoDB: Connection error', { error: err.message });
      });

      // Log the connection state
      logger.info(`   Connection state: ${mongoose.connection.readyState}`);
      // States: 0=disconnected, 1=connected, 2=connecting, 3=disconnecting

      return;  // Success! Exit the retry loop.

    } catch (err) {
      lastError = err;
      logger.warn(`MongoDB connection attempt ${attempt} failed`, {
        error: err.message,
        retryIn: attempt < MAX_RETRIES ? `${RETRY_INTERVAL / 1000}s` : 'giving up'
      });

      if (attempt < MAX_RETRIES) {
        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, RETRY_INTERVAL));
      }
    }
  }

  // All retries exhausted
  throw new Error(`MongoDB connection failed after ${MAX_RETRIES} attempts: ${lastError.message}`);
}

/**
 * disconnectDB() — Gracefully close the MongoDB connection.
 * Called during shutdown to ensure buffered writes complete.
 */
async function disconnectDB() {
  try {
    await mongoose.connection.close();
    logger.info('MongoDB connection closed gracefully');
  } catch (err) {
    logger.error('Error closing MongoDB connection', { error: err.message });
    throw err;
  }
}

module.exports = connectDB;
module.exports.disconnectDB = disconnectDB;

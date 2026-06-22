// ============================================================
// routes/health.js — Health Check Endpoints
// ============================================================
// Express router providing granular health checks for Docker
// healthchecks and monitoring systems.
//
// BASE PATH: / (mounted in server.js)
//
// ENDPOINTS:
//   GET /health           — consolidated system health check
//   GET /health/mongodb   — MongoDB connection health check
//   GET /health/asterisk  — Asterisk core and AMI status check
//   GET /health/ari       — Asterisk Rest Interface status check
//   GET /health/queues    — support queue membership and callers status
// ============================================================

'use strict';

const express               = require('express');
const router                = express.Router();
const mongoose              = require('mongoose');
const logger                = require('../services/logger');
const { getActiveCallsMap } = require('../services/ami');
const { isAriConnected }    = require('../services/ari');

// Helper wrapper to catch asynchronous errors in Express routes
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Helper to wrap AMI Actions in Promises
const sendAmiAction = (ami, action) => {
  return new Promise((resolve) => {
    ami.action(action, (err, response) => {
      if (err) {
        resolve({ status: 'error', error: err.message });
      } else {
        resolve({ status: 'ok', data: response });
      }
    });
  });
};

// ══════════════════════════════════════════════════════════
// GET /health — Consolidated System Health (Liveness Probe)
// ══════════════════════════════════════════════════════════
router.get('/health', asyncHandler(async (req, res) => {
  const dbConnected = mongoose.connection.readyState === 1;
  const amiConnected = !!req.app.locals.ami;
  const ariConnected = isAriConnected();

  const overallOk = dbConnected && amiConnected && ariConnected;
  const httpStatus = overallOk ? 200 : 503;

  res.status(httpStatus).json({
    status: overallOk ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    uptime: `${Math.round(process.uptime())}s`,
    services: {
      api: 'ok',
      mongodb: dbConnected ? 'ok' : 'error',
      asterisk_ami: amiConnected ? 'ok' : 'error',
      asterisk_ari: ariConnected ? 'ok' : 'error'
    }
  });
}));

// ══════════════════════════════════════════════════════════
// GET /health/mongodb — MongoDB connection health
// ══════════════════════════════════════════════════════════
router.get('/health/mongodb', asyncHandler(async (req, res) => {
  const readyState = mongoose.connection.readyState;
  const states = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const stateStr = states[readyState] || 'unknown';

  if (readyState !== 1) {
    return res.status(503).json({
      status: 'error',
      readyState: stateStr,
      timestamp: new Date().toISOString()
    });
  }

  try {
    // Perform a quick ping
    const startTime = Date.now();
    await mongoose.connection.db.admin().ping();
    const pingTimeMs = Date.now() - startTime;

    res.status(200).json({
      status: 'ok',
      readyState: stateStr,
      database: mongoose.connection.name,
      host: mongoose.connection.host,
      pingTime: `${pingTimeMs}ms`,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      readyState: stateStr,
      error: err.message,
      timestamp: new Date().toISOString()
    });
  }
}));

// ══════════════════════════════════════════════════════════
// GET /health/asterisk — Asterisk Core & AMI status
// ══════════════════════════════════════════════════════════
router.get('/health/asterisk', asyncHandler(async (req, res) => {
  const ami = req.app.locals.ami;

  if (!ami) {
    return res.status(503).json({
      status: 'error',
      amiStatus: 'disconnected',
      timestamp: new Date().toISOString()
    });
  }

  const activeMap = getActiveCallsMap();

  // Query Asterisk core status via AMI CoreStatus Action
  const coreStatusResult = await sendAmiAction(ami, { Action: 'CoreStatus' });

  if (coreStatusResult.status === 'error') {
    return res.status(502).json({
      status: 'degraded',
      amiStatus: 'connected',
      error: coreStatusResult.error,
      activeCallsCount: activeMap.size,
      timestamp: new Date().toISOString()
    });
  }

  res.status(200).json({
    status: 'ok',
    amiStatus: 'connected',
    activeCallsCount: activeMap.size,
    asteriskUptime: coreStatusResult.data.corestartupdate + ' ' + coreStatusResult.data.corestartuptime,
    currentCalls: parseInt(coreStatusResult.data.corecurrentcalls, 10) || 0,
    timestamp: new Date().toISOString()
  });
}));

// ══════════════════════════════════════════════════════════
// GET /health/ari — Asterisk Rest Interface connection health
// ══════════════════════════════════════════════════════════
router.get('/health/ari', (req, res) => {
  const ariConnected = isAriConnected();

  if (!ariConnected) {
    return res.status(503).json({
      status: 'error',
      ariStatus: 'disconnected',
      timestamp: new Date().toISOString()
    });
  }

  res.status(200).json({
    status: 'ok',
    ariStatus: 'connected',
    stasisApp: 'ai_calling_agent',
    timestamp: new Date().toISOString()
  });
});

// ══════════════════════════════════════════════════════════
// GET /health/queues — Asterisk queue members and callers
// ══════════════════════════════════════════════════════════
router.get('/health/queues', asyncHandler(async (req, res) => {
  const ami = req.app.locals.ami;

  if (!ami) {
    return res.status(503).json({
      status: 'error',
      error: 'AMI service is disconnected',
      timestamp: new Date().toISOString()
    });
  }

  // Request QueueStatus details from Asterisk
  const queueStatusResult = await sendAmiAction(ami, { Action: 'QueueStatus', Queue: 'support' });

  if (queueStatusResult.status === 'error') {
    return res.status(502).json({
      status: 'error',
      error: queueStatusResult.error,
      timestamp: new Date().toISOString()
    });
  }

  // Asterisk returns generic response objects or individual events.
  // The AMI client wraps the initial response of the QueueStatus action.
  res.status(200).json({
    status: 'ok',
    queueName: 'support',
    strategy: 'ringall',
    response: queueStatusResult.data.message || 'QueueStatus triggered',
    timestamp: new Date().toISOString()
  });
}));

// ══════════════════════════════════════════════════════════
// GET / — Root welcome page showing all routing endpoints
// ══════════════════════════════════════════════════════════
router.get('/', (req, res) => {
  res.status(200).json({
    name:        'AI Calling Agent Backend API',
    version:     '1.0.0',
    layer:       'Layer 1 - Telephony Infrastructure Upgrades',
    status:      'running',
    timestamp:   new Date().toISOString(),
    endpoints: {
      health: {
        consolidated: 'GET /health',
        mongodb:      'GET /health/mongodb',
        asterisk:     'GET /health/asterisk',
        ari:          'GET /health/ari',
        queues:       'GET /health/queues'
      },
      calls: {
        listAll:      'GET /api/calls',
        stats:        'GET /api/calls/stats',
        active:       'GET /api/calls/active',
        getById:      'GET /api/calls/:id',
        getByExt:     'GET /api/calls/ext/:extension',
        originate:    'POST /api/call/originate',
        delete:       'DELETE /api/calls/:id'
      }
    }
  });
});

module.exports = router;

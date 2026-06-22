// ============================================================
// routes/calls.js — Call Management REST API
// ============================================================
// Express router providing CRUD operations on call records.
//
// BASE PATH: /api/calls (mounted in server.js)
//
// ENDPOINTS:
//   GET    /api/calls              — list all calls (paginated)
//   GET    /api/calls/stats        — call statistics
//   GET    /api/calls/active       — currently active calls
//   GET    /api/calls/:id          — get single call by ID
//   GET    /api/calls/ext/:ext     — get calls by extension
//   POST   /api/calls/originate    — originate (place) a new call
//   DELETE /api/calls/:id          — delete a call record
// ============================================================

'use strict';

const express = require('express');
const router  = express.Router();
const logger  = require('../services/logger');
const Call    = require('../models/Call');
const { getActiveCallsMap } = require('../services/ami');

// ── Helper: async error wrapper ───────────────────────────
// Wraps async route handlers so we don't need try/catch in each.
// Any thrown error is passed to Express's error handler via next(err).
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// ══════════════════════════════════════════════════════════
// GET /api/calls — List all calls (paginated)
// ══════════════════════════════════════════════════════════
// Query params:
//   ?page=1      — page number (default: 1)
//   ?limit=20    — results per page (default: 20, max: 100)
//   ?status=     — filter by status (completed, failed, etc.)
//   ?caller=     — filter by caller extension
//   ?callee=     — filter by callee extension
router.get('/', asyncHandler(async (req, res) => {
  const page   = Math.max(1, parseInt(req.query.page,  10) || 1);
  const limit  = Math.min(100, parseInt(req.query.limit, 10) || 20);
  const skip   = (page - 1) * limit;

  // Build dynamic filter from query params
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.caller) filter.caller = req.query.caller;
  if (req.query.callee) filter.callee = req.query.callee;

  // Run count and data queries in parallel (faster than sequential)
  const [total, calls] = await Promise.all([
    Call.countDocuments(filter),
    Call.find(filter)
      .sort({ startTime: -1 })   // newest first
      .skip(skip)
      .limit(limit)
      .lean()
  ]);

  res.json({
    success:    true,
    pagination: {
      total,
      page,
      limit,
      pages: Math.ceil(total / limit)
    },
    data: calls
  });
}));

// ══════════════════════════════════════════════════════════
// GET /api/calls/stats — Call statistics
// ══════════════════════════════════════════════════════════
router.get('/stats', asyncHandler(async (req, res) => {
  const [stats] = await Call.getStats();

  res.json({
    success: true,
    data:    stats || {
      totalCalls:      0,
      answeredCalls:   0,
      answerRate:      0,
      totalDurationSec: 0,
      avgDurationSec:  0,
      maxDurationSec:  0
    }
  });
}));

// ══════════════════════════════════════════════════════════
// GET /api/calls/active — Currently active (in-progress) calls
// ══════════════════════════════════════════════════════════
// Returns calls currently in the AMI service's in-memory map.
router.get('/active', (req, res) => {
  const activeMap    = getActiveCallsMap();
  const activeCalls  = [];

  for (const [channel, state] of activeMap.entries()) {
    activeCalls.push({
      channel,
      caller:    state.caller,
      callee:    state.callee,
      status:    state.status,
      startTime: state.startTime,
      durationSec: Math.round((Date.now() - state.startTime) / 1000)
    });
  }

  res.json({
    success: true,
    count:   activeCalls.length,
    data:    activeCalls
  });
});

// ══════════════════════════════════════════════════════════
// GET /api/calls/ext/:ext — Calls for a specific extension
// ══════════════════════════════════════════════════════════
router.get('/ext/:ext', asyncHandler(async (req, res) => {
  const extension = req.params.ext;
  const limit     = Math.min(100, parseInt(req.query.limit, 10) || 50);

  const calls = await Call.getCallsByExtension(extension, limit);

  res.json({
    success:   true,
    extension: extension,
    count:     calls.length,
    data:      calls
  });
}));

// ══════════════════════════════════════════════════════════
// GET /api/calls/:id — Get a single call by MongoDB ID
// ══════════════════════════════════════════════════════════
router.get('/:id', asyncHandler(async (req, res) => {
  const call = await Call.findById(req.params.id);

  if (!call) {
    return res.status(404).json({
      success: false,
      error:   `Call with ID ${req.params.id} not found`
    });
  }

  res.json({ success: true, data: call });
}));

// ══════════════════════════════════════════════════════════
// POST /api/calls/originate — Originate (place) a new call
// ══════════════════════════════════════════════════════════
// This endpoint tells Asterisk to PLACE a call programmatically.
// Used by the Layer 2 AI agent to initiate outbound calls.
//
// Request body:
//   {
//     "caller": "1001",    // Extension to call FROM
//     "callee": "1002",    // Extension to call TO
//     "context": "internal",
//     "priority": 1
//   }
router.post('/originate', asyncHandler(async (req, res) => {
  const { caller, callee, context = 'internal', priority = 1 } = req.body;

  if (!caller || !callee) {
    return res.status(400).json({
      success: false,
      error:   'Both "caller" and "callee" fields are required'
    });
  }

  // Get the AMI client stored in app.locals
  const ami = req.app.locals.ami;

  if (!ami) {
    return res.status(503).json({
      success: false,
      error:   'AMI service is not connected'
    });
  }

  logger.info(`Originating call: ${caller} → ${callee}`);

  // AMI Originate action:
  // Asterisk calls the "caller" extension first, then connects to "callee"
  // This is how the AI agent will initiate calls in Layer 2.
  ami.action({
    Action:   'Originate',
    Channel:  `PJSIP/${caller}`,    // Call this device first
    Exten:    callee,               // Then route to this extension
    Context:  context,
    Priority: priority,
    CallerID: `AI Agent <${caller}>`,
    Timeout:  30000,                // 30 second ring timeout (milliseconds)
    Async:    'true'               // Non-blocking (don't wait for answer)
  }, (err, response) => {
    if (err) {
      logger.error('AMI Originate failed', { error: err.message });
      return res.status(500).json({
        success: false,
        error:   `Originate failed: ${err.message}`
      });
    }

    logger.info('AMI Originate response', { response });

    res.json({
      success:  true,
      message:  `Call originated: ${caller} → ${callee}`,
      response: response
    });
  });
}));

// ══════════════════════════════════════════════════════════
// DELETE /api/calls/:id — Delete a call record
// ══════════════════════════════════════════════════════════
router.delete('/:id', asyncHandler(async (req, res) => {
  const call = await Call.findByIdAndDelete(req.params.id);

  if (!call) {
    return res.status(404).json({
      success: false,
      error:   `Call with ID ${req.params.id} not found`
    });
  }

  logger.info(`Call record deleted: ${req.params.id}`);

  res.json({
    success: true,
    message: `Call record ${req.params.id} deleted`,
    data:    call
  });
}));

module.exports = router;

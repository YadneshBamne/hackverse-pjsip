// ============================================================
// routes/call.js — Call Control REST API
// ============================================================
//
// BASE PATH: /api/call (mounted in server.js)
//
// ENDPOINTS:
//   POST /api/call/originate  — place a new outbound call leg (unchanged)
//   POST /api/call/play       — play a TTS WAV file on an active channel
//   POST /api/call/transfer   — transfer a channel to a human agent queue
//
// Layer 2 AI flow:
//   conversation-engine generates a WAV → calls POST /play with {channelId, wavPath}
//   conversation-engine decides escalation → calls POST /transfer with {channelId, targetExtension}
// ============================================================

'use strict';

const express = require('express');
const router  = express.Router();
const logger  = require('../services/logger');
const Call    = require('../models/Call');

// Layer 2 AI helpers from ARI service
const { playResponseOnChannel, cancelResponseOnChannel, transferChannelToQueue } = require('../services/ari');

// Helper wrapper to catch asynchronous errors in Express routes
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// ============================================================
// POST /api/call/originate — Outbound call origination (Phase 1)
// ============================================================
/**
 * Initiates an outbound call from source to destination via AMI.
 *
 * Request body:
 * {
 *   "source":      "1001",
 *   "destination": "1002"
 * }
 */
router.post('/originate', asyncHandler(async (req, res) => {
  const { source, destination } = req.body;

  if (!source || !destination) {
    return res.status(400).json({
      success: false,
      error: 'Both "source" and "destination" extensions are required'
    });
  }

  const ami = req.app.locals.ami;
  if (!ami) {
    return res.status(503).json({
      success: false,
      error: 'AMI service is not initialized or connected to Asterisk'
    });
  }

  logger.info(`Outbound origination request received: PJSIP/${source} → ${destination}`);

  // 1. Log the call origination attempt in MongoDB
  const callRecord = new Call({
    caller:        source,
    callee:        destination,
    status:        'initiated',
    callDirection: 'outbound'
  });

  try {
    await callRecord.save();
    logger.debug('Call origination record created in DB', { id: callRecord.id });
  } catch (err) {
    logger.error('Failed to log call attempt in MongoDB', { error: err.message });
    return res.status(500).json({
      success: false,
      error: `Database error: ${err.message}`
    });
  }

  // 2. Issue the Originate action through AMI
  // We dial the source extension first (e.g. MicroSIP/1001),
  // and once they pick up, Asterisk routes the call to the destination (e.g. Zoiper/1002).
  // We pass 'direction=outbound' as a channel variable so the VarSet listener tags it properly.
  ami.action({
    Action:   'Originate',
    Channel:  `PJSIP/${source}`,
    Exten:    destination,
    Context:  'internal',
    Priority: 1,
    CallerID: `Outbound Dial <${source}>`,
    Variable: 'direction=outbound',
    Timeout:  30000,
    Async:    'true' // Run asynchronously to avoid blocking the REST API response
  }, async (err, response) => {
    if (err) {
      logger.error('AMI call origination failed', { error: err.message, callId: callRecord.id });

      // Update Call state to failed in the database
      try {
        callRecord.status = 'failed';
        await callRecord.save();
      } catch (dbErr) {
        logger.error('Failed to update call status to failed', { error: dbErr.message });
      }

      return res.status(500).json({
        success: false,
        error: `Originate action failed: ${err.message}`
      });
    }

    logger.info('AMI call origination command sent successfully', {
      response: response.message,
      callId:   callRecord.id
    });

    res.status(200).json({
      success: true,
      message: `Call origination triggered successfully from ${source} to ${destination}`,
      callId:  callRecord.id
    });
  });
}));

// ============================================================
// POST /api/call/play — Play TTS WAV on an active channel
// ============================================================
/**
 * Called by conversation-engine after TTS generates a response WAV.
 * Plays the WAV file on the active caller's channel via ARI.
 *
 * Request body:
 * {
 *   "channelId": "1719123456.7",              // ARI channel ID
 *   "wavPath":   "/data/responses/uuid_1.wav" // TTS output path in shared volume
 * }
 *
 * Response:
 * {
 *   "success":  true,
 *   "played":   "uuid_1"   // filename without extension
 * }
 *
 * Volume mapping:
 *   TTS writes:       tts-responses:/data/responses/uuid_1.wav
 *   Asterisk reads:   tts-responses:/var/lib/asterisk/sounds/responses/uuid_1
 *   ARI sound URI:    sound:responses/uuid_1
 */
router.post('/play', asyncHandler(async (req, res) => {
  const { channelId, wavPath } = req.body;

  if (!channelId || !wavPath) {
    return res.status(400).json({
      success: false,
      error: 'Both "channelId" and "wavPath" are required'
    });
  }

  logger.info('🔊 /play: TTS playback request', { channelId, wavPath });

  try {
    await playResponseOnChannel(channelId, wavPath);

    // Extract filename for response (same logic as playResponseOnChannel)
    const path     = require('path');
    const filename = path.basename(wavPath, path.extname(wavPath));

    logger.info('✅ /play: Playback initiated', { channelId, filename });

    return res.status(200).json({
      success: true,
      played:  filename
    });
  } catch (playErr) {
    logger.error('❌ /play: Playback failed', {
      channelId, wavPath, error: playErr.message
    });
    return res.status(500).json({
      success: false,
      error: `Playback failed: ${playErr.message}`
    });
  }
}));

// ============================================================
// POST /api/call/transfer — Transfer channel to human agent
// ============================================================
/**
 * Called by conversation-engine when AI decides to escalate to a human.
 * Plays a brief hold/transfer announcement then routes the channel via
 * ARI continueInDialplan to extension 800 (support queue).
 *
 * Request body:
 * {
 *   "channelId":       "1719123456.7", // ARI channel ID
 *   "targetExtension": "800"           // Queue extension in extensions.conf
 * }
 *
 * Response:
 * {
 *   "success":      true,
 *   "transferredTo": "800"
 * }
 *
 * Dialplan flow after transfer:
 *   context=internal, extension=800 → Queue(support_queue)
 *   (defined in asterisk/extensions.conf)
 */
router.post('/transfer', asyncHandler(async (req, res) => {
  const { channelId, targetExtension } = req.body;

  if (!channelId || !targetExtension) {
    return res.status(400).json({
      success: false,
      error: 'Both "channelId" and "targetExtension" are required'
    });
  }

  logger.info('🔀 /transfer: Human escalation request', { channelId, targetExtension });

  // Optionally play a "hold music" or "transferring" announcement first.
  // We attempt to play a pre-recorded prompt; failure is non-fatal.
  try {
    // sound:queue-periodic-announce is a standard Asterisk sound file.
    // Alternatively use a custom TTS-generated transfer message.
    const ariInstance = require('../services/ari').getAriInstance();
    if (ariInstance) {
      const channel   = ariInstance.Channel();
      channel.id      = channelId;
      await new Promise((resolve) => {
        // Non-blocking: just kick off playback, don't wait for it to finish
        channel.play({ media: 'sound:queue-periodic-announce' }, () => resolve());
        // Resolve after a short delay to allow playback to start
        setTimeout(resolve, 1500);
      });
      logger.debug('🔊 /transfer: Hold announcement started', { channelId });
    }
  } catch (holdErr) {
    // Non-fatal — continue with transfer even if hold sound fails
    logger.warn('⚠️  /transfer: Could not play hold announcement (non-fatal)', {
      channelId, error: holdErr.message
    });
  }

  // Transfer the channel to the human queue via ARI continueInDialplan
  try {
    await transferChannelToQueue(channelId, targetExtension);

    logger.info('✅ /transfer: Channel transferred to human queue', {
      channelId, targetExtension
    });

    return res.status(200).json({
      success:      true,
      transferredTo: targetExtension
    });
  } catch (transferErr) {
    logger.error('❌ /transfer: Transfer to human queue failed', {
      channelId, targetExtension, error: transferErr.message
    });
    return res.status(500).json({
      success: false,
      error: `Transfer failed: ${transferErr.message}`
    });
  }
}));

// ============================================================
// POST /api/call/cancel — Halt active playback on a channel
// ============================================================
router.post('/cancel', asyncHandler(async (req, res) => {
  const { channelId } = req.body;

  if (!channelId) {
    return res.status(400).json({
      success: false,
      error: 'The "channelId" parameter is required'
    });
  }

  logger.info('⏹️  /cancel: Playback cancellation request received', { channelId });

  try {
    await cancelResponseOnChannel(channelId);
    return res.status(200).json({ success: true });
  } catch (err) {
    logger.error('❌ /cancel: Playback cancellation failed', { channelId, error: err.message });
    return res.status(500).json({
      success: false,
      error: `Cancellation failed: ${err.message}`
    });
  }
}));

module.exports = router;

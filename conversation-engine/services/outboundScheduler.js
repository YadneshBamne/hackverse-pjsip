'use strict';

const axios = require('axios');
const OutboundQueue = require('../models/OutboundQueue');
const Session = require('../models/Session');
const logger = require('../utils/logger');

const BACKEND_URL = process.env.BACKEND_URL || 'http://backend:3000';
let activeOutboundCall = null;

/**
 * Checks if the current local time is within regulatory dialing hours (09:00 to 19:00).
 * @returns {boolean} True if calling is permitted.
 */
function isDialingHourPermitted() {
  const date = new Date();
  const hour = date.getHours();
  // Call only between 09:00 AM and 07:00 PM
  return hour >= 9 && hour < 19;
}

/**
 * Main polling cycle for the outbound campaigns queue.
 * Resolves the next pending call leg, checks locks, and places the call.
 */
async function pollOutboundQueue() {
  try {
    // 1. Enforce business hour constraints
    if (!isDialingHourPermitted()) {
      return;
    }

    // 2. Prevent concurrent audio-pipeline executions to safeguard GPU VRAM
    if (activeOutboundCall) {
      return;
    }

    // Check if there are any active voice engine stasis sessions
    const activeSessions = await Session.findOne({ status: 'active' });
    if (activeSessions) {
      // Inbound call active, skip outbound to prevent GPU thrashing
      return;
    }

    // 3. Retrieve next pending call leg past its retry backoff schedule
    const callLeg = await OutboundQueue.findOne({
      status: 'pending',
      nextRetryTime: { $lte: new Date() },
      attempts: { $lt: 3 } // Limit to max 3 attempts
    }).sort({ createdAt: 1 });

    if (!callLeg) {
      return; // No pending campaigns
    }

    // Lock the scheduler thread
    activeOutboundCall = callLeg.callId;
    callLeg.status = 'ringing';
    callLeg.attempts += 1;
    await callLeg.save();

    logger.info(`[OutboundDialer] Originating call to ${callLeg.phone} (Attempt ${callLeg.attempts}/${callLeg.maxAttempts})`);

    // 4. Trigger Asterisk originate request via backend
    try {
      const originateRes = await axios.post(`${BACKEND_URL}/api/call/originate`, {
        phone: callLeg.phone,
        exten: '900', // Route through the conversational AI stasis extension
        context: 'from-internal',
        variables: {
          callId: callLeg.callId,
          ticketId: callLeg.ticketId || '',
          callType: callLeg.callType
        }
      }, { timeout: 8000 });

      if (originateRes.data.success) {
        callLeg.status = 'connected';
        callLeg.callLogs.push({
          timestamp: new Date(),
          status: 'originate_success',
          duration: 0
        });
        await callLeg.save();
      } else {
        throw new Error(originateRes.data.error || 'Originate failed');
      }
    } catch (originateErr) {
      logger.error(`[OutboundDialer] Call origination failed for ${callLeg.phone}: ${originateErr.message}`);
      
      // Calculate exponential backoff next retry time (30m, 120m)
      const backoffMinutes = callLeg.attempts === 1 ? 30 : 120;
      callLeg.status = 'pending';
      callLeg.nextRetryTime = new Date(Date.now() + backoffMinutes * 60 * 1000);
      callLeg.callLogs.push({
        timestamp: new Date(),
        status: `failed_retry_scheduled_${backoffMinutes}m`,
        duration: 0
      });
      await callLeg.save();
      activeOutboundCall = null;
    }
  } catch (err) {
    logger.error(`[OutboundDialer] Polling cycle error: ${err.message}`);
    activeOutboundCall = null;
  }
}

/**
 * Called when an outbound call finishes stasis application.
 * Releases the scheduler lock and updates states.
 */
async function completeOutboundCall(callId, finalStatus, duration = 0) {
  try {
    const callLeg = await OutboundQueue.findOne({ callId: callId });
    if (callLeg) {
      callLeg.status = finalStatus;
      callLeg.callLogs.push({
        timestamp: new Date(),
        status: finalStatus,
        duration: duration
      });
      await callLeg.save();
      logger.info(`[OutboundDialer] Completed callId ${callId} with status ${finalStatus}`);
    }
    if (activeOutboundCall === callId) {
      activeOutboundCall = null;
    }
  } catch (err) {
    logger.error(`[OutboundDialer] Error completing callId ${callId}: ${err.message}`);
    activeOutboundCall = null;
  }
}

// Start polling queue every 30 seconds
let pollInterval = null;
function startScheduler() {
  if (!pollInterval) {
    pollInterval = setInterval(pollOutboundQueue, 30000);
    logger.info('[OutboundDialer] Outbound Calling Scheduler started (polling every 30s)');
  }
}

function stopScheduler() {
  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = null;
    logger.info('[OutboundDialer] Outbound Calling Scheduler stopped.');
  }
}

module.exports = {
  startScheduler,
  stopScheduler,
  pollOutboundQueue,
  completeOutboundCall,
  activeOutboundCall: () => activeOutboundCall
};

// ============================================================
// services/ami.js — Asterisk Manager Interface Service
// ============================================================
// Orchestrates connections to Asterisk AMI (port 5038), listens to
// real-time channel, bridge, and queue events, and persists call records.
// ============================================================

'use strict';

const AsteriskManager      = require('asterisk-manager');
const logger               = require('./logger');
const Call                 = require('../models/Call');
const { processRecording } = require('./recordingProcessor');

// In-memory call tracking map.
// Key: channel name (e.g. "PJSIP/1001-00000001")
// Value: call state tracking object
const activeCallsMap = new Map();

/**
 * createAMI() — Create and return a connected AMI client.
 *
 * @returns {AsteriskManager} Connected AMI client instance
 */
function createAMI() {
  const config = {
    host:     process.env.AMI_HOST     || 'asterisk',
    port:     parseInt(process.env.AMI_PORT, 10) || 5038,
    username: process.env.AMI_USERNAME || 'admin',
    secret:   process.env.AMI_SECRET   || 'amiSecret2024!'
  };

  logger.info('Initializing AMI connection', {
    host: config.host,
    port: config.port,
    username: config.username
  });

  const ami = new AsteriskManager(
    config.port,
    config.host,
    config.username,
    config.secret,
    true // Enable event subscriptions
  );

  ami.keepConnected();

  // ── Connection Event Listeners ──────────────────────────
  ami.on('connect', () => {
    logger.info(`🟢 AMI: Connected to Asterisk at ${config.host}:${config.port}`);
  });

  ami.on('disconnect', () => {
    logger.warn('🔴 AMI: Disconnected from Asterisk (auto-reconnecting)');
  });

  ami.on('error', (err) => {
    logger.error('❌ AMI: Connection error', { error: err.message });
  });

  ami.on('reconnect', () => {
    logger.info('🔄 AMI: Reconnecting...');
  });

  // ── Asterisk Event Router ────────────────────────────────
  ami.on('managerevent', (event) => {
    switch (event.event) {
      case 'Newchannel':
        handleNewChannel(event);
        break;
      case 'DialBegin':
        handleDialBegin(event);
        break;
      case 'DialEnd':
        handleDialEnd(event);
        break;
      case 'BridgeEnter':
        handleBridgeEnter(event);
        break;
      case 'VarSet':
        handleVarSet(event);
        break;
      case 'Hangup':
        handleHangup(event);
        break;
      case 'Cdr':
        handleCdr(event);
        break;
      case 'QueueCallerJoin':
        handleQueueCallerJoin(event);
        break;
      case 'QueueCallerLeave':
        handleQueueCallerLeave(event);
        break;
      case 'QueueCallerAbandon':
        handleQueueCallerAbandon(event);
        break;
      case 'AgentConnect':
        handleAgentConnect(event);
        break;
      case 'BlindTransfer':
      case 'AttendedTransfer':
        handleTransfer(event);
        break;
    }
  });

  // Log raw event streams under debug level
  if (process.env.LOG_LEVEL === 'debug') {
    const SPAM_EVENTS = ['RTCPSent', 'RTCPReceived', 'VoicemailUserEntry', 'LocalOptimizationBegin', 'LocalOptimizationEnd'];
    ami.on('managerevent', (event) => {
      if (!SPAM_EVENTS.includes(event.event)) {
        logger.debug(`AMI Event: ${event.event}`, {
          channel: event.channel,
          calleridnum: event.calleridnum,
          uniqueid: event.uniqueid,
          queue: event.queue
        });
      }
    });
  }

  return ami;
}

// ═══════════════════════════════════════════════════════════
// EVENT HANDLERS
// ═══════════════════════════════════════════════════════════

function handleNewChannel(event) {
  const channel = event.channel;
  if (!channel || !channel.startsWith('PJSIP/')) return;

  const callState = {
    channel,
    uniqueid:       event.uniqueid,
    caller:         event.calleridnum || 'unknown',
    callee:         event.exten       || 'unknown',
    startTime:      new Date(),
    status:         'initiated',
    recordingPath:  null,
    bridgeId:       null,
    answeredAt:     null,
    callDirection:  'inbound', // Default to inbound, updated via VarSet
    queueName:      null,
    transferStatus: 'none',
    ringDuration:   0,
    dialBeginTime:  null
  };

  activeCallsMap.set(channel, callState);

  logger.info('📞 New channel created', {
    channel,
    caller: callState.caller,
    callee: callState.callee,
    uniqueid: callState.uniqueid
  });
}

function handleDialBegin(event) {
  const channel = event.channel;
  const callState = activeCallsMap.get(channel);

  if (callState) {
    callState.status        = 'ringing';
    callState.destChannel   = event.destchannel;
    callState.callee        = event.calleridnum || callState.callee;
    callState.dialBeginTime = new Date();

    logger.info('🔔 Dial started (ringing)', {
      caller: callState.caller,
      callee: event.dialstring || callState.callee,
      channel: channel
    });
  }
}

function handleDialEnd(event) {
  const channel = event.channel;
  const callState = activeCallsMap.get(channel);

  if (callState) {
    const dialStatus = (event.dialstatus || '').toLowerCase();
    if (dialStatus && dialStatus !== 'answer') {
      callState.status = dialStatus === 'busy' ? 'busy' : 'failed';
    }

    logger.info(`📊 Dial ended: ${dialStatus.toUpperCase()}`, {
      channel,
      caller: callState.caller,
      callee: callState.callee
    });
  }
}

function handleBridgeEnter(event) {
  const channel = event.channel;
  const callState = activeCallsMap.get(channel);

  if (callState && callState.status !== 'answered') {
    callState.status     = 'answered';
    callState.answeredAt = new Date();
    callState.bridgeId   = event.bridgeuniqueid;

    // Calculate ring time from call initiation
    const ringTimeMs = callState.answeredAt - callState.startTime;
    callState.ringDuration = Math.round(ringTimeMs / 1000);

    logger.info('✅ Call bridged (both parties connected)', {
      channel,
      caller:   callState.caller,
      callee:   callState.callee,
      bridgeId: callState.bridgeId
    });
  }
}

function handleVarSet(event) {
  const channel = event.channel;
  const callState = activeCallsMap.get(channel);

  if (callState) {
    if (event.variable === 'RECORD_FILE') {
      callState.recordingPath = event.value + '.wav';
      logger.debug('Recording path captured', { channel, recordingPath: callState.recordingPath });
    } else if (event.variable === 'direction') {
      callState.callDirection = event.value;
      logger.debug('Call direction captured', { channel, direction: callState.callDirection });
    } else if (event.variable === 'queueName') {
      callState.queueName = event.value;
      logger.debug('Queue name captured', { channel, queueName: callState.queueName });
    }
  }
}

function handleQueueCallerJoin(event) {
  const channel = event.channel;
  const callState = activeCallsMap.get(channel);

  if (callState) {
    callState.queueName = event.queue;
    callState.status    = 'ringing';
    logger.info('👥 Caller joined queue', {
      channel,
      queue: event.queue,
      position: event.position
    });
  }
}

function handleQueueCallerLeave(event) {
  logger.debug('Caller left queue', {
    channel: event.channel,
    queue: event.queue
  });
}

function handleQueueCallerAbandon(event) {
  const channel = event.channel;
  const callState = activeCallsMap.get(channel);

  if (callState) {
    callState.status       = 'abandoned';
    callState.ringDuration = parseInt(event.holdtime, 10) || 0;
    logger.info('🥀 Caller abandoned queue', {
      channel,
      queue: event.queue,
      holdTime: `${event.holdtime}s`
    });
  }
}

function handleAgentConnect(event) {
  const channel = event.channel;
  const callState = activeCallsMap.get(channel);

  if (callState) {
    callState.status     = 'answered';
    callState.answeredAt = new Date();
    callState.callee     = event.membername || callState.callee;
    callState.queueName  = event.queue;

    const ringTimeMs = parseInt(event.ringtime, 10) || 0;
    callState.ringDuration = Math.round(ringTimeMs / 1000);

    logger.info('👥 Agent connected to queue caller', {
      channel,
      agent: event.membername,
      queue: event.queue,
      ringTime: `${callState.ringDuration}s`,
      holdTime: `${event.holdtime}s`
    });
  }
}

function handleTransfer(event) {
  logger.info(`🔄 Transfer event received: ${event.event}`, {
    result: event.result,
    transferer: event.transfererchannel || event.origtransfererchannel,
    transferee: event.transfereechannel
  });

  if (event.result === 'Success') {
    const channel = event.transfereechannel;
    const callState = activeCallsMap.get(channel);
    if (callState) {
      callState.transferStatus = 'transferred';
      callState.status         = 'transferred';
    }
  }
}

async function handleHangup(event) {
  const channel = event.channel;
  if (!channel || !channel.startsWith('PJSIP/')) return;

  const callState = activeCallsMap.get(channel);
  if (!callState) return;

  const endTime = new Date();
  const durationSec = Math.round((endTime - callState.startTime) / 1000);

  const cause = parseInt(event.cause, 10) || 0;
  let finalStatus = callState.status;

  // Map hangup cause to Call status if not set
  if (finalStatus !== 'completed' && finalStatus !== 'abandoned' && finalStatus !== 'transferred') {
    if (cause === 0 || cause === 16) {
      finalStatus = callState.answeredAt ? 'completed' : 'cancelled';
    } else if (cause === 17) {
      finalStatus = 'busy';
    } else if (cause === 18 || cause === 19) {
      finalStatus = 'no-answer';
    } else if (cause === 20 || cause === 21) {
      finalStatus = 'rejected';
    } else if (cause === 47 || cause === 3) {
      finalStatus = 'unavailable';
    } else {
      finalStatus = 'failed';
    }
  }

  callState.status  = finalStatus;
  callState.endTime = endTime;

  logger.info(`📴 Call ended`, {
    channel,
    caller:   callState.caller,
    callee:   callState.callee,
    duration: `${durationSec}s`,
    status:   finalStatus,
    cause:    `${cause} (${event.causetxt || 'unknown'})`
  });

  // Extract WAV file recording metadata dynamically (Phase 5)
  let recordingMetadata = null;
  if (callState.recordingPath) {
    recordingMetadata = await processRecording(callState.recordingPath);
  }

  try {
    const callRecord = new Call({
      channel:           callState.channel,
      uniqueid:          callState.uniqueid,
      caller:            callState.caller,
      callee:            callState.callee,
      startTime:         callState.startTime,
      answeredAt:        callState.answeredAt,
      endTime:           callState.endTime,
      duration:          durationSec,
      status:            callState.status,
      recordingPath:     callState.recordingPath,
      hangupCause:       cause,
      hangupText:        event.causetxt || 'Unknown',
      callDirection:     callState.callDirection,
      queueName:         callState.queueName,
      transferStatus:    callState.transferStatus,
      ringDuration:      callState.ringDuration,
      recordingMetadata: recordingMetadata
    });

    await callRecord.save();

    logger.info('💾 Call record saved to MongoDB', {
      id:       callRecord._id,
      caller:   callRecord.caller,
      callee:   callRecord.callee,
      duration: callRecord.duration,
      status:   callRecord.status
    });
  } catch (err) {
    logger.error('❌ Failed to save call record to MongoDB', {
      error:   err.message,
      channel: channel
    });
  }

  activeCallsMap.delete(channel);
  logger.debug(`Active calls in memory: ${activeCallsMap.size}`);
}

async function handleCdr(event) {
  logger.info('📋 CDR Event received', {
    src:         event.source,
    dst:         event.destination,
    disposition: event.disposition,
    duration:    event.duration,
    billsec:     event.billableseconds
  });

  if (event.uniqueid) {
    try {
      await Call.findOneAndUpdate(
        { uniqueid: event.uniqueid },
        {
          $set: {
            billingSeconds: parseInt(event.billableseconds, 10) || 0,
            disposition:    event.disposition,
            ...(event.userfield && { recordingPath: event.userfield })
          }
        },
        { new: true }
      );
    } catch (err) {
      logger.debug('CDR update to MongoDB failed (non-critical)', { error: err.message });
    }
  }
}

function getActiveCallsMap() {
  return activeCallsMap;
}

module.exports = { createAMI, getActiveCallsMap };

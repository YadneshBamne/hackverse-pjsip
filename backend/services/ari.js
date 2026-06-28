// ============================================================
// services/ari.js — Asterisk REST Interface Service (Layer 2 AI Orchestration)
// ============================================================
//
// LAYER 2 AI VOICE AGENT ARCHITECTURE
// ────────────────────────────────────
//  Caller ──SIP──► Asterisk ──ARI──► This Service
//                      │
//                 (Mixing Bridge)
//                 /            \
//           Caller Channel    ExternalMedia Channel
//                                    │ RTP/UDP
//                             audio-processor:9998-10002
//                                    │ HTTP
//                           conversation-engine:4000
//                               │           │
//                            llm:11434   tts:5500
//
// FLOW PER CALL:
//   1. StasisStart → answer caller → start audio-processor session (get UDP port)
//   2. Create ExternalMedia channel → pipe caller audio to Whisper STT
//   3. Create mixing bridge → join caller + ExternalMedia → audio flows bidirectionally
//   4. Start conversation-engine session → get greeting WAV path
//   5. Play greeting WAV on caller channel via ARI sound playback
//   6. Thereafter: audio-processor transcribes → conversation-engine responds → TTS generates WAV
//      → backend /play endpoint plays WAV on caller channel
//   7. StasisEnd → tear down bridge, stop sessions
// ============================================================

'use strict';

const ariClient = require('ari-client');
const axios     = require('axios');
const path      = require('path');
const crypto    = require('crypto');
const logger    = require('./logger');


// ── Module-level State ──────────────────────────────────────
let ariClientInstance = null;
let isConnected       = false;
let reconnectTimer    = null;

/**
 * Active sessions map: channelId → session state
 *
 * @type {Map<string, {
 *   sessionId: string,
 *   callerId:  string,
 *   bridgeId:  string | null,
 *   externalMediaChannelId: string | null,
 *   setupComplete: boolean
 * }>}
 */
const activeSessions = new Map();

// ── Service URLs (from environment / shared constants) ──────
const AUDIO_PROCESSOR_URL     = process.env.AUDIO_PROCESSOR_URL     || 'http://audio-processor:5555';
const CONVERSATION_ENGINE_URL = process.env.CONVERSATION_ENGINE_URL || 'http://conversation-engine:4000';

async function logLatencyEvent(sessionId, channelId, eventName, metadata = {}) {
  try {
    await axios.post(`${CONVERSATION_ENGINE_URL}/api/v1/monitor/latency/event`, {
      sessionId,
      channelId,
      eventName,
      metadata
    }, { timeout: 2000 });
  } catch (err) {
    logger.debug(`[LatencyProfiler] Failed to log event ${eventName}: ${err.message}`);
  }
}

// ============================================================
// connectARI() — Connect to Asterisk REST Interface (ARI)
// ============================================================
function connectARI() {
  const config = {
    host:     process.env.ARI_HOST     || 'asterisk',
    port:     process.env.ARI_PORT     || '8088',
    username: process.env.ARI_USERNAME || 'ari_admin',
    secret:   process.env.ARI_SECRET   || 'ariSecretSecure2026!'
  };

  const url = `http://${config.host}:${config.port}`;

  logger.info('🔌 ARI: Connecting to Asterisk REST Interface', {
    url,
    username: config.username
  });

  ariClient.connect(url, config.username, config.secret, (err, client) => {
    if (err) {
      logger.error('❌ ARI: Connection failed (retrying in 10s)', { error: err.message });
      isConnected = false;
      triggerReconnect();
      return;
    }

    logger.info('🟢 ARI: Connected to Asterisk REST Interface');
    ariClientInstance = client;
    isConnected       = true;

    // Clear any stale reconnect timer
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    // ── Register Stasis Event Listeners ──────────────────
    client.on('StasisStart', handleStasisStart.bind(null, client));
    client.on('StasisEnd',   handleStasisEnd.bind(null, client));
    client.on('PlaybackFinished', handlePlaybackFinished);

    // Handle WebSocket drops → reconnect
    client.on('WebSocketDisconnect', () => {
      logger.warn('🔴 ARI: WebSocket dropped — scheduling reconnect');
      isConnected = false;
      triggerReconnect();
    });

    // Start Stasis application WebSocket loop
    try {
      client.start('ai_calling_agent');
      logger.info("🚀 ARI: Stasis application 'ai_calling_agent' active");
    } catch (startErr) {
      logger.error('❌ ARI: Failed to start Stasis loop', { error: startErr.message });
      isConnected = false;
      triggerReconnect();
    }
  });
}

// ============================================================
// handleStasisStart — Layer 2 AI Session Setup
// ============================================================
async function handleStasisStart(client, event, channel) {
  // ── Guard: skip ExternalMedia channels ─────────────────
  // When we create the ExternalMedia channel below, it also triggers StasisStart.
  // Detect and skip it to avoid recursion.
  const isExternalMedia =
    channel.id.includes('external-media') ||
    (channel.name && channel.name.startsWith('UnicastRTP'));

  if (isExternalMedia) {
    logger.debug('⏭️  ARI: Skipping ExternalMedia channel in StasisStart', {
      channelId: channel.id,
      channelName: channel.name
    });
    return;
  }

  const callerId  = channel.caller ? channel.caller.number : 'unknown';
  const channelId = channel.id;
  const sessionId = crypto.randomUUID(); // Node.js built-in (v14.17+)

  logLatencyEvent(sessionId, channelId, 'SIP_INVITE');

  logger.info('📞 ARI StasisStart: Inbound AI call session', {
    channelId,
    callerId,
    sessionId
  });

  // Initialise session state immediately so StasisEnd can clean up
  // even if setup is still in progress (race-condition guard)
  activeSessions.set(channelId, {
    sessionId,
    callerId,
    bridgeId:               null,
    externalMediaChannelId: null,
    setupComplete:          false,
    playbackQueue:          [],
    activePlaybackId:       null
  });

  // ── Step 1: Answer the caller channel ──────────────────
  try {
    await channel.answer();
    logLatencyEvent(sessionId, channelId, 'SIP_ANSWER');
    logLatencyEvent(sessionId, channelId, 'ARI_START');
    logger.info('✅ ARI: Channel answered', { channelId, sessionId });
  } catch (answerErr) {
    logger.error('❌ ARI: Failed to answer channel', {
      channelId, sessionId, error: answerErr.message
    });
    activeSessions.delete(channelId);
    return;
  }

  // ── Step 2: Start audio-processor session → get UDP port ──
  let audioPort;
  try {
    logger.info('🎙️  ARI: Starting audio-processor session', { sessionId, channelId });
    const { data: audioData } = await axios.post(
      `${AUDIO_PROCESSOR_URL}/session/start`,
      { sessionId, callerId, channelId },
      { timeout: 10000 }
    );
    audioPort = audioData.port;
    logger.info('✅ ARI: audio-processor session started', { sessionId, audioPort });
  } catch (audioErr) {
    logger.error('❌ ARI: audio-processor /session/start failed', {
      sessionId, channelId, error: audioErr.message
    });
    // Still proceed — agent can work without STT in degraded mode;
    // or hang up gracefully depending on product requirements.
    // For now: abort and hang up.
    await safeHangup(channel, channelId, sessionId);
    return;
  }

  // ── Step 3: Create ExternalMedia channel ───────────────
  // Asterisk will stream raw RTP audio (slin/8kHz) to audio-processor via UDP.
  let externalMediaChannel;
  try {
    logger.info('📡 ARI: Creating ExternalMedia channel', {
      sessionId,
      externalHost: `audio-processor:${audioPort}`
    });
    externalMediaChannel = await client.channels.externalMedia({
      app:           'ai_calling_agent',
      external_host: `audio-processor:${audioPort}`, // e.g. audio-processor:9998
      format:        'slin',       // signed linear 16-bit @ 8000 Hz (Whisper input)
      encapsulation: 'rtp',
      transport:     'udp',
      direction:     'both'        // bidirectional: STT in, TTS out
    });
    logLatencyEvent(sessionId, channelId, 'EXTERNAL_MEDIA_READY');
    logger.info('✅ ARI: ExternalMedia channel created', {
      sessionId,
      externalMediaChannelId: externalMediaChannel.id
    });
  } catch (extErr) {
    logger.error('❌ ARI: Failed to create ExternalMedia channel', {
      sessionId, channelId, error: extErr.message
    });
    await safeHangup(channel, channelId, sessionId);
    await stopAudioProcessorSession(sessionId);
    return;
  }

  // ── Step 4: Create Mixing Bridge ───────────────────────
  // A mixing bridge combines audio from all channels added to it.
  // Caller ↔ ExternalMedia will share audio, letting audio-processor hear the caller.
  let bridge;
  try {
    logger.info('🌉 ARI: Creating mixing bridge', { sessionId });
    bridge = await client.bridges.create({ type: 'mixing' });
    logger.info('✅ ARI: Mixing bridge created', { sessionId, bridgeId: bridge.id });
  } catch (bridgeErr) {
    logger.error('❌ ARI: Failed to create mixing bridge', {
      sessionId, channelId, error: bridgeErr.message
    });
    await safeHangup(channel, channelId, sessionId);
    await stopAudioProcessorSession(sessionId);
    await safeDestroyChannel(externalMediaChannel, sessionId);
    return;
  }

  // ── Step 5: Add channels to bridge ─────────────────────
  try {
    await bridge.addChannel({ channel: channelId });
    logger.debug('✅ ARI: Caller channel added to bridge', { channelId, bridgeId: bridge.id });

    await bridge.addChannel({ channel: externalMediaChannel.id });
    logger.debug('✅ ARI: ExternalMedia channel added to bridge', {
      externalMediaChannelId: externalMediaChannel.id,
      bridgeId: bridge.id
    });
  } catch (addErr) {
    logger.error('❌ ARI: Failed to add channels to bridge', {
      sessionId, error: addErr.message
    });
    await safeHangup(channel, channelId, sessionId);
    await stopAudioProcessorSession(sessionId);
    await safeDestroyChannel(externalMediaChannel, sessionId);
    await safeDestroyBridge(bridge, sessionId);
    return;
  }

  // Update session state with bridge/externalMedia IDs
  const session = activeSessions.get(channelId);
  if (session) {
    session.bridgeId               = bridge.id;
    session.externalMediaChannelId = externalMediaChannel.id;
  }

  // ── Step 6: Start conversation-engine session → get greeting ──
  let greetingWav;
  try {
    logger.info('🧠 ARI: Starting conversation-engine session', { sessionId, callerId, channelId });
    const { data: convData } = await axios.post(
      `${CONVERSATION_ENGINE_URL}/session/start`,
      { sessionId, callerId, channelId },
      { timeout: 15000 }
    );
    greetingWav = convData.greetingWav; // e.g. '/data/responses/uuid_0.wav'
    logger.info('✅ ARI: conversation-engine session started', { sessionId, greetingWav });
  } catch (convErr) {
    logger.error('❌ ARI: conversation-engine /session/start failed', {
      sessionId, channelId, error: convErr.message
    });
    // Non-fatal: continue without greeting, call is still bridged to audio-processor
    greetingWav = null;
  }

  // ── Step 7: Play greeting WAV on caller channel ─────────
  // TTS writes to /data/responses/uuid_0.wav
  // Asterisk reads from /var/lib/asterisk/sounds/responses/ (shared volume mount)
  // ARI sound URI: sound:responses/<filename-without-extension>
  if (greetingWav) {
    try {
      await playResponseOnChannel(channelId, greetingWav);
      logger.info('🔊 ARI: Greeting WAV playback started', { sessionId, greetingWav });
    } catch (playErr) {
      logger.error('⚠️  ARI: Failed to play greeting WAV (non-fatal)', {
        sessionId, channelId, greetingWav, error: playErr.message
      });
    }
  }

  // Mark setup complete
  if (activeSessions.get(channelId)) {
    activeSessions.get(channelId).setupComplete = true;
  }

  logger.info('🎯 ARI: Layer 2 AI session fully established', {
    sessionId,
    channelId,
    bridgeId:               bridge.id,
    externalMediaChannelId: externalMediaChannel.id,
    audioPort
  });
}

// ============================================================
// handleStasisEnd — Tear Down AI Session on Hang-up
// ============================================================
async function handleStasisEnd(client, event, channel) {
  const channelId = channel.id;
  const session   = activeSessions.get(channelId);

  if (!session) {
    // Not a session we track (could be ExternalMedia or other channels)
    logger.debug('⏭️  ARI StasisEnd: No tracked session for channel', { channelId });
    return;
  }

  const { sessionId, bridgeId, externalMediaChannelId } = session;

  logger.info('📴 ARI StasisEnd: Cleaning up AI session', { channelId, sessionId });

  // Remove from map immediately to prevent duplicate cleanup
  activeSessions.delete(channelId);

  // ── Stop audio-processor session ────────────────────────
  await stopAudioProcessorSession(sessionId);

  // ── Stop conversation-engine session ────────────────────
  try {
    await axios.post(
      `${CONVERSATION_ENGINE_URL}/session/end`,
      { sessionId, channelId },
      { timeout: 8000 }
    );
    logger.info('✅ ARI: conversation-engine session ended', { sessionId });
  } catch (convErr) {
    logger.warn('⚠️  ARI: Failed to notify conversation-engine of session end', {
      sessionId, error: convErr.message
    });
  }

  // ── Destroy ExternalMedia channel ───────────────────────
  if (externalMediaChannelId) {
    try {
      await ariClientInstance.channels.hangup({ channelId: externalMediaChannelId });
      logger.info('✅ ARI: ExternalMedia channel destroyed', { externalMediaChannelId, sessionId });
    } catch (hangupErr) {
      // Channel may already be gone — not fatal
      logger.debug('⚠️  ARI: ExternalMedia channel already closed', {
        externalMediaChannelId, error: hangupErr.message
      });
    }
  }

  // ── Destroy mixing bridge ───────────────────────────────
  if (bridgeId) {
    try {
      await ariClientInstance.bridges.destroy({ bridgeId });
      logger.info('✅ ARI: Mixing bridge destroyed', { bridgeId, sessionId });
    } catch (bridgeErr) {
      logger.debug('⚠️  ARI: Bridge already destroyed', { bridgeId, error: bridgeErr.message });
    }
  }

  logger.info('🏁 ARI: Session cleanup complete', { sessionId, channelId });
}

// ============================================================
// playResponseOnChannel — Play a TTS WAV file on a channel
// ============================================================
/**
 * Plays a TTS-generated WAV file on an active Asterisk channel via ARI.
 *
 * @param {string} channelId - ARI channel ID of the caller
 * @param {string} wavPath   - Absolute path to WAV, e.g. '/data/responses/uuid_1.wav'
 * @returns {Promise<void>}
 *
 * HOW IT WORKS:
 *   TTS service writes: /data/responses/<uuid>_<n>.wav  (in tts-responses volume)
 *   Asterisk reads from: /var/lib/asterisk/sounds/responses/<uuid>_<n>  (same volume)
 *   ARI sound URI:        sound:responses/<uuid>_<n>  (no extension)
 */
async function playResponseOnChannel(channelId, wavPath) {
  if (!ariClientInstance) {
    throw new Error('ARI client not connected');
  }

  const session = activeSessions.get(channelId);
  if (!session) {
    throw new Error(`Session not found for channel: ${channelId}`);
  }

  // If a playback is already active on this channel, queue it (streaming/sequence playback)
  if (session.activePlaybackId) {
    if (!session.playbackQueue) {
      session.playbackQueue = [];
    }
    session.playbackQueue.push(wavPath);
    logger.info('📋 ARI: Playback queued (another playback is active)', { channelId, wavPath });
    return;
  }

  // Extract filename without extension: '/data/responses/uuid_1.wav' → 'uuid_1'
  const filename = path.basename(wavPath, path.extname(wavPath));
  const soundUri = `sound:responses/${filename}`;

  logger.info('🔊 ARI: Playing response WAV', { channelId, filename, soundUri });

  const channel = ariClientInstance.Channel();
  channel.id    = channelId;

  return new Promise((resolve, reject) => {
    channel.play({ media: soundUri }, (playErr, playback) => {
      if (playErr) {
        logger.error('❌ ARI: Playback failed', { channelId, filename, error: playErr.message });
        return reject(playErr);
      }
      logLatencyEvent(session.sessionId, channelId, 'PLAYBACK_START', { filename });
      logger.info('▶️  ARI: Playback started', {
        channelId,
        filename,
        playbackId: playback ? playback.id : 'n/a'
      });

      if (playback) {
        session.activePlaybackId = playback.id;
      }

      resolve(playback);
    });
  });
}

/**
 * Halts any active audio playback on the channel immediately.
 * Required for Phase 2 (Barge-in / Interruption handling).
 *
 * @param {string} channelId
 * @returns {Promise<void>}
 */
async function cancelResponseOnChannel(channelId) {
  const session = activeSessions.get(channelId);
  if (!session) {
    logger.debug('⏹️  ARI: No session found to cancel playback', { channelId });
    return;
  }

  // Clear playback queue
  if (session.playbackQueue) {
    session.playbackQueue = [];
  }

  if (!session.activePlaybackId) {
    logger.debug('⏹️  ARI: No active playback to cancel', { channelId });
    return;
  }

  const playbackId = session.activePlaybackId;
  session.activePlaybackId = null; // Clear immediately to avoid duplicates

  if (!ariClientInstance) {
    throw new Error('ARI client not connected');
  }

  logger.info('⏹️  ARI: Cancelling active playback', { channelId, playbackId });
  try {
    await ariClientInstance.playbacks.stop({ playbackId });
    logger.info('✅ ARI: Playback cancelled successfully', { channelId, playbackId });
  } catch (err) {
    // Playback might have already finished naturally
    logger.debug('⚠️  ARI: Playback cancellation request skipped (likely already stopped)', {
      channelId, playbackId, error: err.message
    });
  }
}

/**
 * PlaybackFinished event handler — plays the next queued WAV file if any.
 */
async function handlePlaybackFinished(event, playback) {
  const playbackId = playback.id;
  logger.info('⏹️  ARI: Playback finished event', { playbackId });

  // Find the session that owns this playback
  let foundChannelId = null;
  let session = null;
  for (const [chanId, sess] of activeSessions.entries()) {
    if (sess.activePlaybackId === playbackId) {
      foundChannelId = chanId;
      session = sess;
      break;
    }
  }

  if (!session) return;

  logLatencyEvent(session.sessionId, foundChannelId, 'PLAYBACK_END', { playbackId });
  session.activePlaybackId = null;

  if (session.playbackQueue && session.playbackQueue.length > 0) {
    const nextWav = session.playbackQueue.shift();
    logger.info('▶️  ARI: Playing next queued WAV', { channelId: foundChannelId, wavPath: nextWav });
    try {
      await playResponseOnChannel(foundChannelId, nextWav);
    } catch (playErr) {
      logger.error('❌ ARI: Failed to play next queued WAV', { channelId: foundChannelId, error: playErr.message });
      // Call self to process remainder of queue if this one failed
      handlePlaybackFinished(event, playback);
    }
  }
}

// ============================================================
// transferChannelToQueue — Route caller to human agent queue
// ============================================================
/**
 * Transfers a caller channel back into the Asterisk dialplan for human escalation.
 *
 * @param {string} channelId       - ARI channel ID of the caller
 * @param {string} extension       - Target extension, e.g. '800' for support queue
 * @returns {Promise<void>}
 *
 * HOW IT WORKS:
 *   ARI continueInDialplan hands the channel back to Asterisk extensions.conf.
 *   Extension 800 in context 'internal' should be a Queue() application
 *   routing to human agents. This exits the Stasis application cleanly.
 */
async function transferChannelToQueue(channelId, extension) {
  if (!ariClientInstance) {
    throw new Error('ARI client not connected');
  }

  logger.info('🔀 ARI: Transferring channel to human queue', { channelId, extension });

  try {
    await ariClientInstance.channels.continueInDialplan({
      channelId,
      context:   'internal',
      extension,   // '800' for support queue (defined in extensions.conf)
      priority:  1
    });
    logger.info('✅ ARI: Channel transferred to dialplan', { channelId, extension });
  } catch (transferErr) {
    logger.error('❌ ARI: Transfer failed', {
      channelId, extension, error: transferErr.message
    });
    throw transferErr;
  }
}

// ============================================================
// Internal Helpers
// ============================================================

/** POST to audio-processor to stop a session (non-throwing) */
async function stopAudioProcessorSession(sessionId) {
  try {
    await axios.post(
      `${AUDIO_PROCESSOR_URL}/session/stop`,
      { sessionId },
      { timeout: 8000 }
    );
    logger.info('✅ ARI: audio-processor session stopped', { sessionId });
  } catch (err) {
    logger.warn('⚠️  ARI: Failed to stop audio-processor session', {
      sessionId, error: err.message
    });
  }
}

/** Hang up a channel without throwing */
async function safeHangup(channel, channelId, sessionId) {
  try {
    await channel.hangup();
    logger.info('📵 ARI: Channel hung up (setup failure)', { channelId, sessionId });
  } catch (_) {
    // Already hung up — ignore
  }
  activeSessions.delete(channelId);
}

/** Destroy an ExternalMedia channel without throwing */
async function safeDestroyChannel(externalMediaChannel, sessionId) {
  try {
    await externalMediaChannel.hangup();
  } catch (e) {
    logger.debug('⚠️  ARI: safeDestroyChannel error (ignored)', { sessionId, error: e.message });
  }
}

/** Destroy a bridge without throwing */
async function safeDestroyBridge(bridge, sessionId) {
  try {
    await bridge.destroy();
  } catch (e) {
    logger.debug('⚠️  ARI: safeDestroyBridge error (ignored)', { sessionId, error: e.message });
  }
}

// ============================================================
// triggerReconnect — Exponential-style retry (10s fixed)
// ============================================================
function triggerReconnect() {
  if (!reconnectTimer) {
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectARI();
    }, 10000);
  }
}

// ============================================================
// Exports
// ============================================================
/**
 * isAriConnected() — Returns ARI WebSocket connection status.
 * @returns {boolean}
 */
function isAriConnected() {
  return isConnected;
}

/**
 * getAriInstance() — Returns the active ari-client instance.
 * @returns {object|null}
 */
function getAriInstance() {
  return ariClientInstance;
}

module.exports = {
  connectARI,
  isAriConnected,
  getAriInstance,
  playResponseOnChannel,
  cancelResponseOnChannel,
  transferChannelToQueue
};

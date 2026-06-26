'use strict';

/**
 * services/escalationManager.js
 * Determines whether a conversation should be escalated to a human agent,
 * and triggers the escalation by notifying the backend service.
 *
 * Escalation triggers:
 *   1. Explicit keyword match (multi-language)
 *   2. Consecutive low-confidence LLM responses (≥ 2 turns below threshold)
 *   3. Intent === 'escalation_request'
 *
 * Shared constants:
 *   - Backend URL:            http://backend:3000
 *   - Low confidence threshold: 0.35
 *   - Consecutive turns needed: 2
 */

const axios = require('axios');
const Session = require('../models/Session');
const logger = require('../utils/logger');

const BACKEND_URL = 'http://backend:3000';
const LOW_CONFIDENCE_THRESHOLD = 0.25;
const LOW_CONFIDENCE_CONSECUTIVE_LIMIT = 6;  // raised from 4 — small LLMs frequently score below threshold
const TRANSFER_EXTENSION = '800';

/**
 * Keywords that trigger immediate escalation.
 * Covers English, Hindi (transliterated + script), and Marathi.
 */
const ESCALATION_KEYWORDS = [
  // English — require explicit human-transfer phrases, not single words
  'transfer me to human',
  'connect me to human',
  'connect me to agent',
  'human agent please',
  'talk to human',
  'speak to human',
  'talk to a person',
  'speak to a person',
  'real person',
  'live agent',
  'connect me to officer',
  'transfer to officer',
  'speak to an officer',
  'talk to an officer',
  'speak to supervisor',
  'talk to supervisor',
  'human supervisor',
  'human officer',
  'human help please',
  'operator',
  'supervisor',
  // Hindi (Devanagari + transliteration) — explicit transfer requests only
  'manav adhikari se baat',
  'transfer karo',
  'officer se baat',
  'agent chahiye',
  'इंसान से बात करो',
  'एजेंट चाहिए',
  'अधिकारी से मिलाओ',
  'मानव एजेंट',
  'ट्रांसफर करो',
  'ऑपरेटर से बात',
  'अधिकारी से बात',
  'पर्यवेक्षक से बात',
  // Marathi
  'माणसाशी बोलायचे',
  'अधिकाऱ्याशी जोडा',
  'ट्रान्सफर करा',
  'पर्यवेक्षक',
  'अधिकारी',
];

/**
 * Checks whether the transcript or intent warrants escalation.
 *
 * @param {string} transcript       - Latest user utterance (raw text)
 * @param {string} intent           - Detected intent from intentDetector
 * @param {number} confidence       - Intent detection confidence (0.0–1.0)
 * @param {object} session          - Mongoose Session document
 * @returns {{ escalate: boolean, reason: string }}
 */
function shouldEscalate(transcript, intent, confidence, session) {
  const lowerTranscript = (transcript || '').toLowerCase();

  // 1. Explicit keyword check
  for (const keyword of ESCALATION_KEYWORDS) {
    if (lowerTranscript.includes(keyword.toLowerCase())) {
      return {
        escalate: true,
        reason: `Explicit escalation keyword detected: "${keyword}"`,
      };
    }
  }

  // 2. Intent-based escalation
  if (intent === 'escalation_request') {
    return {
      escalate: true,
      reason: 'Caller explicitly requested escalation (intent: escalation_request)',
    };
  }

  // 3. Consecutive low-confidence check
  const currentConsecutive = session?.consecutiveLowConfidence || 0;
  if (
    confidence < LOW_CONFIDENCE_THRESHOLD &&
    currentConsecutive + 1 >= LOW_CONFIDENCE_CONSECUTIVE_LIMIT
  ) {
    return {
      escalate: true,
      reason: `Low confidence (${confidence.toFixed(2)}) for ${currentConsecutive + 1} consecutive turns`,
    };
  }

  return { escalate: false, reason: '' };
}

/**
 * Triggers escalation: updates session status and notifies the backend
 * to transfer the call to a human agent extension.
 *
 * @param {string} sessionId   - Session to escalate
 * @param {string} channelId   - Asterisk channel to transfer
 * @param {string} reason      - Human-readable escalation reason
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
async function triggerEscalation(sessionId, channelId, reason) {
  logger.info(
    `[EscalationManager] Triggering escalation for session ${sessionId} | reason: ${reason}`
  );

  const Notification = require('../models/Notification');
  const websocket = require('./websocket');

  try {
    // Create database notification
    const alert = new Notification({
      title: 'Human Escalation Triggered',
      message: `Call session ${sessionId.slice(0, 8)} escalated to human: ${reason}`,
      priority: 'high',
      category: 'HUMAN_ESCALATION',
      readStatus: false
    });
    await alert.save().catch((err) => logger.error(`[EscalationManager] Notification save error: ${err.message}`));
    
    // Dispatch via socket
    websocket.sendNotification(alert);

    // Update session status in MongoDB
    await Session.findOneAndUpdate(
      { sessionId },
      {
        $set: {
          status: 'escalated',
          escalationReason: reason,
          endTime: new Date(),
        },
      }
    );

    // Notify backend to transfer the call
    await axios.post(
      `${BACKEND_URL}/api/call/transfer`,
      {
        channelId,
        targetExtension: TRANSFER_EXTENSION,
        sessionId,
        reason,
      },
      {
        timeout: 5000,
        headers: { 'Content-Type': 'application/json' },
      }
    );

    logger.info(
      `[EscalationManager] Escalation successful for session ${sessionId} → extension ${TRANSFER_EXTENSION}`
    );
    return { success: true };
  } catch (err) {
    // Log but don't throw — escalation notification failure shouldn't crash the engine
    logger.error(`[EscalationManager] Backend notification failed: ${err.message}`);

    // Attempt session update even if backend call failed
    try {
      await Session.findOneAndUpdate(
        { sessionId },
        { $set: { status: 'escalated', escalationReason: reason } }
      );
    } catch (dbErr) {
      logger.error(`[EscalationManager] DB update also failed: ${dbErr.message}`);
    }

    return { success: false, error: err.message };
  }
}

module.exports = { shouldEscalate, triggerEscalation };

'use strict';

/**
 * services/sessionManager.js
 * CRUD operations for call sessions in MongoDB.
 * Provides a clean interface for session lifecycle management.
 */

const Session = require('../models/Session');
const logger = require('../utils/logger');

/** Maximum number of turns to include in LLM context */
const MAX_CONTEXT_TURNS = 10;

/**
 * Creates a new session in MongoDB.
 *
 * @param {string} sessionId  - UUID v4 identifier
 * @param {string} callerId   - Caller's phone number / SIP URI
 * @param {string} channelId  - Asterisk channel ID
 * @param {string} [language] - Initial language hint (default: 'en')
 * @returns {Promise<Session>}
 */
async function createSession(sessionId, callerId, channelId, language = 'en') {
  try {
    const session = new Session({
      sessionId,
      callerId,
      channelId,
      language,
      status: 'active',
      startTime: new Date(),
    });
    await session.save();
    logger.info(`[SessionManager] Session created: ${sessionId}`);
    return session;
  } catch (err) {
    logger.error(`[SessionManager] createSession error: ${err.message}`);
    throw err;
  }
}

/**
 * Retrieves a session by its sessionId.
 *
 * @param {string} sessionId
 * @returns {Promise<Session|null>}
 */
async function getSession(sessionId) {
  try {
    return await Session.findOne({ sessionId });
  } catch (err) {
    logger.error(`[SessionManager] getSession error: ${err.message}`);
    throw err;
  }
}

/**
 * Adds a turn to a session and refreshes the context string.
 *
 * @param {string} sessionId
 * @param {'user'|'assistant'} role
 * @param {string} text
 * @param {string|null} intent
 * @param {number|null} confidence
 * @param {string|null} language
 * @returns {Promise<Session>}
 */
async function addTurn(
  sessionId,
  role,
  text,
  intent = null,
  confidence = null,
  language = null
) {
  try {
    const session = await getSession(sessionId);
    if (!session) throw new Error(`Session not found: ${sessionId}`);

    session.turns.push({
      role,
      text,
      timestamp: new Date(),
      intent,
      confidence,
      language: language || session.language,
    });

    // 1. Layer 1: Immediate Memory (last 2 turns)
    const recentTurns = session.turns.slice(-2);
    const immediateMemory = recentTurns
      .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`)
      .join('\n');

    // 2. Layer 2: Working Memory (Slots, Workflow State, Intent)
    const meta = session.profileMetadata || {};
    const slots = meta.extractedSlots || {};
    const workingMemory = [
      `- Intent: ${intent || session.turns[session.turns.length - 1].intent || 'complaint'}`,
      `- Slots: Name=${slots.citizenName || 'null'}, Location=${slots.location || 'null'}, Category=${slots.category || 'null'}, Department=${slots.department || 'null'}`,
      `- State: ${meta.workflowState || 'greeting'}`
    ].join('\n');

    // 3. Layer 3: Long-Term Summary (Summary of earlier conversation)
    let longTermSummary = '';
    if (session.turns.length > 4) {
      const oldTurns = session.turns.slice(0, -2);
      let summaryParts = [];
      if (slots.citizenName) summaryParts.push(`Name confirmed as ${slots.citizenName}`);
      if (slots.location) summaryParts.push(`Location specified near ${slots.location}`);
      if (slots.category) summaryParts.push(`Complaint registered under ${slots.category}`);
      if (slots.description && slots.description !== 'yes' && slots.description !== 'no') {
        summaryParts.push(`Details described: "${slots.description}"`);
      }
      
      longTermSummary = summaryParts.length > 0 
        ? summaryParts.join('. ') + '.'
        : 'Grievance helpline session initialized.';
    } else {
      longTermSummary = 'Helpline assistant greeted the caller.';
    }

    // Combine into unified 3-layer sliding context
    session.context = [
      `[Layer 1: Immediate Memory]`,
      immediateMemory,
      `\n[Layer 2: Working Memory]`,
      workingMemory,
      `\n[Layer 3: Long-Term Summary]`,
      longTermSummary
    ].join('\n');

    await session.save();
    return session;
  } catch (err) {
    logger.error(`[SessionManager] addTurn error: ${err.message}`);
    throw err;
  }
}

/**
 * Closes a session: sets status, calculates duration, saves end time.
 *
 * @param {string} sessionId
 * @param {object} [endData]                       - Optional overrides
 * @param {string} [endData.status]                - 'completed'|'escalated'|'failed'
 * @param {string} [endData.summary]               - Call summary text
 * @param {string} [endData.sentiment]             - 'positive'|'neutral'|'negative'
 * @param {string} [endData.escalationReason]      - Reason for escalation
 * @returns {Promise<Session>}
 */
async function closeSession(sessionId, endData = {}) {
  try {
    const session = await getSession(sessionId);
    if (!session) throw new Error(`Session not found: ${sessionId}`);

    const now = new Date();
    session.endTime = now;
    session.duration = Math.round(
      (now.getTime() - session.startTime.getTime()) / 1000
    );
    session.status = endData.status || 'completed';

    if (endData.summary !== undefined) session.summary = endData.summary;
    if (endData.sentiment !== undefined) session.sentiment = endData.sentiment;
    if (endData.escalationReason !== undefined)
      session.escalationReason = endData.escalationReason;

    await session.save();
    logger.info(
      `[SessionManager] Session closed: ${sessionId} | status: ${session.status} | duration: ${session.duration}s`
    );
    return session;
  } catch (err) {
    logger.error(`[SessionManager] closeSession error: ${err.message}`);
    throw err;
  }
}

/**
 * Returns the last MAX_CONTEXT_TURNS turns of a session formatted
 * as a plain-text conversation for LLM context injection.
 *
 * Format:
 *   User: <text>
 *   Assistant: <text>
 *   ...
 *
 * @param {string} sessionId
 * @returns {Promise<string>}
 */
async function getContextString(sessionId) {
  try {
    const session = await getSession(sessionId);
    if (!session) return '';
    return session.context || '';
  } catch (err) {
    logger.error(`[SessionManager] getContextString error: ${err.message}`);
    return '';
  }
}

module.exports = {
  createSession,
  getSession,
  addTurn,
  closeSession,
  getContextString,
};

'use strict';

/**
 * services/safetyLayer.js
 * Advanced Safety Layer and Toxicity Filter.
 * Checks caller input for profanity, abuse, threats, and harassment.
 * Handles warning and escalation logic on multi-strike violation.
 */

const logger = require('../utils/logger');

// Common profanity and abuse keywords (multilingual)
const TOXIC_PATTERNS = [
  /\b(fuck|shit|asshole|bitch|bastard|dick|cunt|idiot|stupid)\b/i,
  /\b(harami|saala|kamina|kamine|bhadva|chutiya|gaali|chutye|bhenchod|madarchod)\b/i,
  /\b(shana|murkh|nalayak|bevda|bhikari)\b/i,
  /(kill you|threat|abuse|burn|destroy|hang up|harm you|marna|patak|jaan se)/i
];

const WARNING_RESPONSES = {
  en: 'Please maintain professional language so I can assist you.',
  hi: 'कृपया अभद्र भाषा का प्रयोग न करें ताकि मैं आपकी सहायता कर सकूँ।',
  mr: 'कृपया सभ्य भाषेचा वापर करा जेणेकरून मी तुम्हाला मदत करू शकेन.'
};

/**
 * Evaluates caller transcript against safety policies.
 *
 * @param {string} transcript - User transcript
 * @param {object} session    - Active Mongoose session object
 * @returns {Promise<{safe: boolean, action: string, responseText: string|null, reason: string|null}>}
 */
async function checkSafety(transcript, session) {
  const text = transcript || '';
  const isViolating = TOXIC_PATTERNS.some(regex => regex.test(text));

  if (!isViolating) {
    return { safe: true, action: 'none', responseText: null, reason: null };
  }

  // Initialise session metadata if not present
  if (!session.profileMetadata) {
    session.profileMetadata = {};
  }
  
  // Track strikes
  let strikes = (session.profileMetadata.abuseStrikes || 0) + 1;
  session.profileMetadata.abuseStrikes = strikes;
  session.markModified('profileMetadata');
  await session.save();

  logger.warn(`[SafetyLayer] Safety violation detected. Session: ${session.sessionId} | Strike: ${strikes}`);

  if (strikes === 1) {
    const lang = session.language || 'en';
    const warning = WARNING_RESPONSES[lang] || WARNING_RESPONSES.en;
    return {
      safe: false,
      action: 'warning',
      responseText: warning,
      reason: 'First-turn abuse warning'
    };
  } else {
    // Strike 2 or more -> trigger human supervisor escalation
    return {
      safe: false,
      action: 'escalate',
      responseText: null,
      reason: 'Repeated safety violation (abuse/threats)'
    };
  }
}

module.exports = {
  checkSafety
};

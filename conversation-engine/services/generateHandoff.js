'use strict';

/**
 * services/generateHandoff.js
 * Human Agent Assist Handoff Generator.
 * Compiles call summary, grievance category, sentiment, priority, and caller history
 * into a structured object for the human supervisor dashboard upon escalation.
 */

const CallerProfile = require('../models/CallerProfile');
const Grievance = require('../models/Grievance');
const logger = require('../utils/logger');

/**
 * Generates a complete handover briefing package.
 *
 * @param {object} session - Mongoose Session document
 * @returns {Promise<object>} Handover briefing package
 */
async function generateHandoffBrief(session) {
  logger.info(`[Handoff] Generating agent handover brief for session ${session.sessionId} ...`);

  try {
    // 1. Fetch caller profile history
    const profile = await CallerProfile.findOne({ callerId: session.callerId });
    const pastTicketsCount = profile?.grievanceHistory?.length || 0;

    // 2. Fetch latest grievance details if captured
    let activeGrievance = null;
    if (session.grievanceId) {
      activeGrievance = await Grievance.findById(session.grievanceId);
    } else {
      activeGrievance = await Grievance.findOne({ sessionId: session.sessionId }).sort({ createdAt: -1 });
    }

    // 3. Compile dialogue transcript summary
    const dialogueSummary = session.turns
      .map(t => `${t.role === 'user' ? 'Caller' : 'Agent'}: ${t.text}`)
      .join('\n');

    // 4. Formulate the brief
    const handoff = {
      sessionId: session.sessionId,
      callerId: session.callerId,
      channelId: session.channelId,
      escalationReason: session.escalationReason || 'Low confidence classification threshold exceeded',
      language: session.language,
      sentimentTrend: session.turns.slice(-3).map(t => t.sentiment).filter(Boolean),
      currentSentiment: session.sentiment || 'Neutral',
      pastTicketsCount: pastTicketsCount,
      priority: activeGrievance?.priority || 'medium',
      grievanceCategory: activeGrievance?.category || 'other',
      grievanceLocation: activeGrievance?.location || 'unknown',
      grievanceDescription: activeGrievance?.description || 'Complaint details incomplete',
      ticketId: activeGrievance?.ticketId || 'GRV-PENDING',
      dialogueSummary: dialogueSummary.substring(0, 1000) // Truncate to first 1000 chars for layout
    };

    // Save the brief to session metadata for dashboard retrieval
    if (!session.profileMetadata) {
      session.profileMetadata = {};
    }
    session.profileMetadata.handoffBrief = handoff;
    session.markModified('profileMetadata');
    await session.save();

    logger.info(`[Handoff] Brief generated and saved for channel ${session.channelId}`);
    return handoff;
  } catch (err) {
    logger.error(`[Handoff] Failed to generate handoff brief: ${err.message}`);
    return {
      sessionId: session.sessionId,
      callerId: session.callerId,
      channelId: session.channelId,
      error: 'Failed to compile telemetry brief'
    };
  }
}

module.exports = {
  generateHandoffBrief
};

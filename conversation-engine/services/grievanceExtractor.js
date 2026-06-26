'use strict';

/**
 * services/grievanceExtractor.js
 * Extracts structured grievance data from the full conversation transcript
 * using the Ollama LLM, then persists it to MongoDB as a Grievance document.
 *
 * Shared constants:
 *   - Ollama URL: http://llm:11434
 *   - Model:      qwen2.5:3b
 */

const axios = require('axios');
const Grievance = require('../models/Grievance');
const Session = require('../models/Session');
const { buildGrievancePrompt } = require('../prompts/grievance');
const logger = require('../utils/logger');

const deptEngine = require('./deptEngine');
const duplicateDetector = require('./duplicateDetector');
const clusteringEngine = require('./clusteringEngine');

const OLLAMA_URL = 'http://llm:11434';
const MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:0.5b';
const EXTRACTION_TIMEOUT_MS = 15000; // Grievance extraction can be slower

const VALID_CATEGORIES = [
  'road', 'water', 'electricity', 'sanitation', 'healthcare', 'education',
  'noise', 'drainage', 'streetlight', 'garbage', 'encroachment',
  'public_transport', 'corruption', 'other'
];

/**
 * Attempts to parse JSON from the LLM response text.
 * Handles cases where the LLM wraps JSON in prose or code fences.
 *
 * @param {string} rawText
 * @returns {object|null}
 */
function parseJsonFromLLM(rawText) {
  try {
    return JSON.parse(rawText.trim());
  } catch {
    // Try extracting JSON block from response
    const match = rawText.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Extracts grievance data from the full session transcript and saves to MongoDB.
 *
 * @param {string} sessionId       - Session ID to extract grievance for
 * @param {string} fullTranscript  - Complete formatted conversation text
 * @returns {Promise<Grievance|null>} The saved Grievance document, or null on failure
 */
async function extractGrievance(sessionId, fullTranscript) {
  if (!fullTranscript || fullTranscript.trim().length < 20) {
    logger.warn(`[GrievanceExtractor] Transcript too short for session ${sessionId}`);
    return null;
  }

  // Avoid duplicate extraction
  const existing = await Grievance.findOne({ sessionId });
  if (existing) {
    logger.info(`[GrievanceExtractor] Grievance already exists for session ${sessionId}: ${existing.ticketId}`);
    return existing;
  }

  const prompt = buildGrievancePrompt(fullTranscript);

  let extracted;
  try {
    const response = await axios.post(
      `${OLLAMA_URL}/api/generate`,
      {
        model: MODEL,
        prompt,
        stream: false,
        format: 'json',
        keep_alive: -1,
        options: {
          temperature: 0.1,
          num_predict: 300,
        },
      },
      {
        timeout: EXTRACTION_TIMEOUT_MS,
        headers: { 'Content-Type': 'application/json' },
      }
    );

    const rawText =
      response.data?.response || response.data?.message?.content || '';
    extracted = parseJsonFromLLM(rawText);
  } catch (err) {
    logger.error(`[GrievanceExtractor] Ollama call failed: ${err.message}`);
    return null;
  }

  if (!extracted) {
    logger.warn(`[GrievanceExtractor] Failed to parse LLM JSON for session ${sessionId}`);
    return null;
  }

  // Require at least a description to save the grievance
  if (!extracted.description || extracted.description.trim().length < 5) {
    logger.warn(`[GrievanceExtractor] No description extracted for session ${sessionId}`);
    return null;
  }

  // Normalize category
  const category = VALID_CATEGORIES.includes(extracted.category)
    ? extracted.category
    : 'other';

  try {
    // Get session info for linkage
    const session = await Session.findOne({ sessionId });

    // 1. Run duplicate check
    const duplicateCheck = await duplicateDetector.detectDuplicate(
      category,
      extracted.location || 'unknown',
      extracted.description
    );

    // 2. Recommend department & SLA profile
    const recommended = await deptEngine.recommendDepartment(
      category,
      extracted.description
    );

    // Generate unique ticket ID
    const ticketId = await Grievance.generateTicketId();

    const isDup = duplicateCheck.status === 'LIKELY_DUPLICATE' || duplicateCheck.status === 'POSSIBLE_DUPLICATE';

    const grievance = new Grievance({
      sessionId,
      callerId: session?.callerId || 'unknown',
      ticketId,
      category,
      department: recommended.department,
      priority: recommended.priority,
      slaDeadline: new Date(Date.now() + recommended.slaHours * 60 * 60 * 1000),
      isDuplicate: isDup,
      parentTicketId: duplicateCheck.matchedTicket,
      location: extracted.location || null,
      citizenName: extracted.citizenName || null,
      contactNumber: extracted.contactNumber || null,
      description: extracted.description.trim(),
      language: session?.language || 'en',
      rawTranscript: fullTranscript,
      extractedData: extracted,
      createdAt: new Date(),
    });

    if (duplicateCheck.status === 'LIKELY_DUPLICATE') {
      grievance.status = 'closed';
      grievance.auditLog.push({
        fromStatus: 'open',
        toStatus: 'closed',
        changedBy: 'System (Duplicate Detector)',
        reason: `Linked to parent ticket ${duplicateCheck.matchedTicket} as likely duplicate.`
      });
    }

    await grievance.save();

    // Link grievance to session
    if (session) {
      session.grievanceId = grievance._id;
      session.complaintStatus = 'logged';
      await session.save();
    }

    // 3. Process spatial-temporal clustering in the background
    clusteringEngine.processClustering(grievance).catch(err => {
      logger.error(`[GrievanceExtractor] Clustering post-save check failed: ${err.message}`);
    });

    logger.info(
      `[GrievanceExtractor] Grievance logged: ${ticketId} | category: ${category} | duplicateStatus: ${duplicateCheck.status} | session: ${sessionId}`
    );
    return grievance;
  } catch (err) {
    logger.error(`[GrievanceExtractor] DB save error: ${err.message}`);
    return null;
  }
}

module.exports = { extractGrievance };

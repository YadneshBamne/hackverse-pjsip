'use strict';

const Grievance = require('../models/Grievance');
const qdrant = require('./qdrantClient');
const logger = require('../utils/logger');

/**
 * Checks for duplicate tickets based on same category, location, and description similarity.
 * Utilizes a hybrid lexical (word overlap) and semantic (Qdrant vector similarity) matching pipeline.
 * @param {string} category - The classified category (e.g. road, water).
 * @param {string} location - The reported location.
 * @param {string} description - The complaint detail text.
 * @returns {Promise<object>} Detection status, matchedTicket, and similarity score.
 */
async function detectDuplicate(category, location, description) {
  try {
    // 1. Find other open or in-progress complaints matching same category and location regex
    const activeGrievances = await Grievance.find({
      category: category,
      location: { $regex: new RegExp(location, 'i') },
      status: { $in: ['open', 'in_progress'] }
    });

    if (activeGrievances.length === 0) {
      return { status: 'NEW_COMPLAINT', matchedTicket: null, similarity: 0.0 };
    }

    // 2. Lexical word overlap check (heuristic matching for exact keywords)
    let highestScore = 0.0;
    let matchedTicket = null;

    const queryWords = new Set(description.toLowerCase().split(/\W+/).filter(w => w.length > 3));

    for (const ticket of activeGrievances) {
      const ticketWords = ticket.description.toLowerCase().split(/\W+/).filter(w => w.length > 3);
      if (ticketWords.length === 0) continue;
      
      let matches = 0;
      ticketWords.forEach(w => {
        if (queryWords.has(w)) matches++;
      });
      
      const overlapRatio = matches / Math.min(queryWords.size, ticketWords.length);
      if (overlapRatio > highestScore) {
        highestScore = overlapRatio;
        matchedTicket = ticket;
      }
    }

    // 3. Semantic vector similarity check
    const collectionName = (category === 'road' || category === 'water' || category === 'electricity' || category === 'sanitation')
      ? 'grievance_procedures'
      : 'faq_knowledge';
      
    try {
      const searchRes = await qdrant.searchKnowledge(collectionName, description, 3);
      if (searchRes && searchRes.length > 0) {
        const bestMatch = searchRes[0];
        // If vector match is strong, use it to boost confidence
        if (bestMatch.score > highestScore) {
          highestScore = bestMatch.score;
          // Find if one of our active grievances matches the payload
          const matchedDb = activeGrievances.find(g => 
            g.description.toLowerCase().includes(bestMatch.payload.content?.substring(0, 15).toLowerCase()) ||
            bestMatch.payload.content?.toLowerCase().includes(g.description.substring(0, 15).toLowerCase())
          );
          if (matchedDb) {
            matchedTicket = matchedDb;
          }
        }
      }
    } catch (qdrantErr) {
      logger.warn(`[DuplicateDetector] Qdrant lookup bypassed: ${qdrantErr.message}`);
    }

    // 4. Threshold routing
    if (matchedTicket) {
      if (highestScore >= 0.80) {
        return { status: 'LIKELY_DUPLICATE', matchedTicket: matchedTicket.ticketId, similarity: highestScore };
      } else if (highestScore >= 0.60) {
        return { status: 'POSSIBLE_DUPLICATE', matchedTicket: matchedTicket.ticketId, similarity: highestScore };
      }
    }

    return { status: 'NEW_COMPLAINT', matchedTicket: null, similarity: highestScore };
  } catch (err) {
    logger.error(`[DuplicateDetector] Detection failed: ${err.message}`);
    return { status: 'NEW_COMPLAINT', matchedTicket: null, similarity: 0.0 };
  }
}

module.exports = { detectDuplicate };

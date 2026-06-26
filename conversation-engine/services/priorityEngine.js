'use strict';

/**
 * services/priorityEngine.js
 * Intelligent Priority Scoring Engine.
 * Calculates low, medium, high, or critical priority based on
 * grievance category, caller sentiment, and safety-critical keywords.
 */

const logger = require('../utils/logger');

// Critical urgency keywords indicating emergency or severe safety hazards
const CRITICAL_KEYWORDS = [
  'accident', 'emergency', 'injured', 'hospital', 'danger', 'collapse', 'fire',
  'apghat', 'dhoka', 'hospital madhe', 'aag', 'durghatna', 'khatra', 'chot'
];

// High urgency keywords indicating significant public service outages
const HIGH_KEYWORDS = [
  'outage', 'contamination', 'flood', 'broken pipe', 'leakage', 'blackout',
  'paani nahi', 'cut off', 'leak', 'pur', 'short circuit'
];

/**
 * Calculates priority level based on turn inputs.
 *
 * @param {string} transcript - The latest user transcript
 * @param {string} category   - The grievance category (e.g. 'water', 'road')
 * @param {string} sentiment  - Turn sentiment ('Angry', 'Frustrated', 'Neutral', 'Happy', 'Urgent')
 * @returns {string} - 'low' | 'medium' | 'high' | 'urgent'
 */
function calculatePriority(transcript, category, sentiment) {
  const text = (transcript || '').toLowerCase();
  
  // 1. Initial base priority by category
  let priority = 'low';
  
  if (['water', 'electricity', 'healthcare'].includes(category)) {
    priority = 'medium';
  } else if (['corruption', 'other'].includes(category)) {
    priority = 'low';
  } else {
    priority = 'medium'; // road, sanitation, noise, etc.
  }

  // 2. Adjust based on category outages
  if (category === 'water' && (text.includes('outage') || text.includes('no water') || text.includes('ganda paani') || text.includes('contaminated'))) {
    priority = 'high';
  }
  if (category === 'electricity' && (text.includes('outage') || text.includes('no power') || text.includes('blackout') || text.includes('short circuit'))) {
    priority = 'high';
  }

  // 3. Keyword overrides (immediate critical safety check)
  const containsCritical = CRITICAL_KEYWORDS.some(kw => text.includes(kw));
  const containsHigh = HIGH_KEYWORDS.some(kw => text.includes(kw));

  if (containsCritical) {
    priority = 'urgent';
  } else if (containsHigh && priority !== 'urgent') {
    priority = 'high';
  }

  // 4. Sentiment elevation
  // If caller is Angry or Urgent, escalate priority by 1 level
  if (sentiment === 'Angry' || sentiment === 'Urgent') {
    if (priority === 'low') {
      priority = 'medium';
    } else if (priority === 'medium') {
      priority = 'high';
    } else if (priority === 'high') {
      priority = 'urgent';
    }
  }

  logger.debug(`[PriorityEngine] Scored priority: '${priority}' (category: ${category}, sentiment: ${sentiment})`);
  return priority;
}

module.exports = {
  calculatePriority
};

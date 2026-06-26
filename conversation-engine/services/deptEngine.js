'use strict';

const DepartmentMapping = require('../models/DepartmentMapping');
const logger = require('../utils/logger');

/**
 * Calculates a match score between a clean text query and department keywords.
 * @param {string} text - The input description text.
 * @param {string[]} keywords - The array of keywords to check.
 * @returns {number} Confidence score between 0.0 and 1.0.
 */
function calculateConfidence(text, keywords) {
  if (!text || !keywords || keywords.length === 0) return 0.5;
  const tokens = text.toLowerCase().split(/\W+/);
  let matched = 0;
  keywords.forEach(kw => {
    if (tokens.includes(kw.toLowerCase())) matched++;
  });
  // Jaccard-like scaling: min 0.5, max 1.0 based on matches
  return Math.min(1.0, 0.5 + (matched / keywords.length) * 0.5);
}

/**
 * Recommends a department, priority, and SLA profile for a complaint description.
 * @param {string} category - The classified category.
 * @param {string} description - The user transcript/description.
 * @returns {Promise<object>} Recommendation metadata object.
 */
async function recommendDepartment(category, description) {
  try {
    const mapping = await DepartmentMapping.findOne({ category: category, active: true });
    if (!mapping) {
      logger.warn(`[DeptEngine] No department mapping configuration for category: ${category}`);
      return {
        category: category,
        department: 'General Administration',
        escalationDepartment: 'Municipal Commissioner Office',
        confidence: 0.50,
        priority: 'medium',
        slaHours: 72,
        escalationChain: []
      };
    }

    const confidence = calculateConfidence(description, mapping.keywords);

    // Dynamic escalation priority override based on urgent vocabulary
    let suggestedPriority = mapping.defaultPriority;
    const emergencyKeywords = ['emergency', 'accident', 'injury', 'danger', 'flood', 'leakage', 'power cut', 'outage', 'fire', 'bribe', 'corruption'];
    const descLower = description.toLowerCase();
    const hasEmergency = emergencyKeywords.some(kw => descLower.includes(kw));

    if (hasEmergency) {
      suggestedPriority = 'urgent';
    }

    return {
      category: category,
      department: mapping.departmentName,
      escalationDepartment: mapping.escalationDepartment,
      confidence: parseFloat(confidence.toFixed(2)),
      priority: suggestedPriority,
      slaHours: suggestedPriority === 'urgent' ? 24 : mapping.defaultSLAHours,
      escalationChain: mapping.escalationChain
    };
  } catch (err) {
    logger.error(`[DeptEngine] Recommendation calculation failed: ${err.message}`);
    throw err;
  }
}

module.exports = { recommendDepartment };

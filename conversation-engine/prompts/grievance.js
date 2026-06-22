'use strict';

/**
 * prompts/grievance.js
 * Prompt template for structured grievance data extraction from conversation.
 * The LLM always returns a strict JSON object — no prose.
 */

/**
 * Builds the grievance extraction prompt.
 *
 * @param {string} fullTranscript - Complete conversation text (all turns)
 * @returns {string} Full prompt string for Ollama
 */
function buildGrievancePrompt(fullTranscript) {
  return `You are a data extraction system for a government grievance helpline. From the conversation transcript below, extract all available grievance details and return ONLY a valid JSON object. Do NOT add any explanation, prose, or markdown.

Conversation transcript:
"""
${fullTranscript}
"""

Extract the information and return this exact JSON structure:
{
  "category": "<one of: road, water, electricity, sanitation, healthcare, education, corruption, noise, other>",
  "department": "<responsible government department name, or null>",
  "priority": "<one of: low, medium, high, urgent — based on severity described>",
  "location": "<specific location/address/area mentioned, or null>",
  "citizenName": "<citizen's name if mentioned, or null>",
  "contactNumber": "<phone number if mentioned, or null>",
  "description": "<concise English description of the grievance — required, summarize if needed>"
}

Rules:
- description is REQUIRED. Summarize the core complaint in 1–2 sentences in English.
- For all other fields: if not mentioned in the conversation, use null.
- category MUST be exactly one of the listed values. Choose the closest match.
- priority guidance: urgent = immediate safety risk, high = daily life severely impacted, medium = inconvenient, low = minor issue.
- department examples: Public Works Department, Jal Board, Electricity Board, Municipal Corporation, Health Department, Education Department.
- Return ONLY valid JSON. No additional text.`;
}

module.exports = { buildGrievancePrompt };

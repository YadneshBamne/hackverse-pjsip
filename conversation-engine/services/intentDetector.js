'use strict';

/**
 * services/intentDetector.js
 * High-performance Intent Detector and Few-Shot Slot Extractor.
 * Uses fast keyword-matching for intents and a tiny few-shot LLM call
 * for location and name slot extraction.
 */

const axios = require('axios');
const { detectLanguage } = require('./languageDetector');
const logger = require('../utils/logger');

const OLLAMA_URL = 'http://llm:11434';
const MODEL = process.env.OLLAMA_INTENT_MODEL || process.env.OLLAMA_MODEL || 'qwen2.5:0.5b';

const GREETING_KEYWORDS = [
  'hello', 'hi', 'hey', 'good morning', 'good afternoon', 'good evening',
  'namaste', 'namaskar', 'pranam', 'hola', 'suno',
  'नमस्ते', 'नमस्कार', 'प्रणाम', 'हे', 'हॅलो'
];

const FAREWELL_KEYWORDS = [
  'bye', 'goodbye', 'thank you', 'thanks', 'alvida', 'shukriya', 'ok bye',
  'बाय', 'धन्यवाद', 'थँक्यू', 'शुक्रिया', 'अलविदा', 'आभारी'
];

const CATEGORY_KEYWORDS = {
  road: ['road', 'street', 'pothole', 'sadak', 'rasta', 'सडक', 'रास्ता', 'रस्ता'],
  water: ['water', 'leak', 'pipe', 'pani', 'paani', 'पानी', 'पाणी'],
  electricity: ['electr', 'power', 'light', 'bijli', 'current', 'बिजली', 'वीज'],
  sanitation: ['garbage', 'trash', 'waste', 'smell', 'sanitat', 'kachra', 'safai', 'कचरा', 'स्वच्छता', 'bins', 'bin'],
  noise: ['noise', 'speaker', 'loud', 'aawaz', 'आवाज']
};

const STATUS_KEYWORDS = [
  'status', 'check', 'ticket', 'pata karo', 'kya hua', 'स्थिति', 'तिकीट', 'तिकीट नंबर'
];

const ESCALATION_KEYWORDS = [
  'human', 'person', 'officer', 'supervisor', 'operator', 'agent', 'transfer', 'connect',
  'अधिकारी', 'पर्यवेक्षक', 'इंसान', 'ऑपरेटर', 'ट्रान्सफर', 'जोडा'
];

/**
 * Detects intent and extracts slots using heuristics + few-shot LLM.
 */
async function detectIntent(transcript, contextHistory = '', sessionLanguage = 'en') {
  const text = (transcript || '').trim();
  const lowerText = text.toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, "");
  const lang = detectLanguage(text);

  // 1. Fast-Path Heuristic: Greetings
  if (lowerText.split(/\s+/).length <= 2 && GREETING_KEYWORDS.includes(lowerText)) {
    logger.info(`[IntentDetector] Heuristic greeting detected (lang: ${lang})`);
    return {
      intent: 'greeting',
      confidence: 1.0,
      subIntent: null,
      language: lang,
      summary: 'User greeted the assistant',
      location: null,
      citizenName: null,
      description: null
    };
  }

  // 2. Fast-Path Heuristic: Farewells
  if (lowerText.split(/\s+/).length <= 2 && FAREWELL_KEYWORDS.includes(lowerText)) {
    logger.info(`[IntentDetector] Heuristic farewell detected (lang: ${lang})`);
    return {
      intent: 'farewell',
      confidence: 1.0,
      subIntent: null,
      language: lang,
      summary: 'User said goodbye or thank you',
      location: null,
      citizenName: null,
      description: null
    };
  }

  // 3. Heuristic Classification
  let intent = 'unclear';
  let category = null;
  let confidence = 0.5;

  // Run category heuristics
  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some(kw => lowerText.includes(kw))) {
      category = cat;
      intent = 'complaint';
      confidence = 0.95;
      break;
    }
  }

  // Status check heuristics
  if (STATUS_KEYWORDS.some(kw => lowerText.includes(kw))) {
    intent = 'status_check';
    confidence = 0.95;
  }

  // Escalation request heuristics
  if (ESCALATION_KEYWORDS.some(kw => lowerText.includes(kw))) {
    intent = 'escalation_request';
    confidence = 0.95;
  }

  // If no category matched but contains complaint keywords, default to other
  if (intent === 'unclear' && (lowerText.includes('complain') || lowerText.includes('complaint') || lowerText.includes('shikayat') || lowerText.includes('takrar'))) {
    intent = 'complaint';
    category = 'other';
    confidence = 0.9;
  }

  // 4. Few-Shot LLM Slot Extraction for location and name
  let location = null;
  let name = null;

  try {
    const slotPrompt = `[Task] Extract slots (location, name) from the message. Output ONLY JSON.
JSON format: {"location": "street or sector or landmark or house number or null", "name": "person's name or null"}

Examples:
Input: "Hi, I want to complain about the garbage. It hasn't been picked up from Sector 4 for the last four days."
Output: {"location": "Sector 4", "name": null}

Input: "It's near the main park, house number 45. The bins are completely overflowing, and the smell is terrible!"
Output: {"location": "near the main park, house number 45", "name": null}

Input: "My name is Rahul."
Output: {"location": null, "name": "Rahul"}

Input: "Area is Vasant Vihar, pin code 411005. Ek main water pipe phat gaya..."
Output: {"location": "Vasant Vihar, pin code 411005", "name": null}

Input: "${text}"
Output:`;

    const slotResponse = await axios.post(
      `${OLLAMA_URL}/api/generate`,
      {
        model: MODEL,
        prompt: slotPrompt,
        stream: false,
        format: 'json',
        keep_alive: -1,
        options: {
          temperature: 0.0,
          num_predict: 50,
          num_thread: 6
        }
      },
      { timeout: 20000 }
    );

    const parsed = JSON.parse(slotResponse.data?.response || '{}');
    location = parsed.location && parsed.location !== 'null' && parsed.location !== 'area' ? parsed.location : null;
    name = parsed.name && parsed.name !== 'null' && parsed.name !== 'user' ? parsed.name : null;

  } catch (err) {
    logger.error(`[IntentDetector] Few-shot slot extraction failed (non-fatal): ${err.message}`);
  }

  // If name or location is provided, and intent is unclear, treat it as complaint to keep workflow active
  if (intent === 'unclear' && (location || name)) {
    intent = 'complaint';
    confidence = 0.85;
  }

  logger.info(
    `[IntentDetector] Result: intent=${intent} (${confidence.toFixed(2)}) | category=${category} | location=${location} | name=${name}`
  );

  return {
    intent,
    confidence,
    subIntent: category,
    language: lang,
    summary: text.slice(0, 50),
    location,
    citizenName: name,
    description: text
  };
}

module.exports = { detectIntent };

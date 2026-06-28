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
const { buildIntentPrompt } = require('../prompts/intent');

const OLLAMA_URL = 'http://llm:11434';
const MODEL = process.env.OLLAMA_INTENT_MODEL || process.env.OLLAMA_MODEL || 'qwen2.5:0.5b';

const EMERGENCY_KEYWORDS = [
  'fire', 'blast', 'explode', 'accident', 'injury', 'danger', 'spark', 'flood', 'drown',
  'आग', 'विस्फोट', 'अपघात', 'धोका', 'पूर', 'शॉर्ट सर्किट', 'वायर'
];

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
  road: [
    'road', 'street', 'pothole', 'potholes', 'pit', 'roadway', 'sadak', 'rasta', 'khadda', 'khadde',
    'सडक', 'रास्ता', 'रस्ता', 'खड्डा', 'खड्डे', 'डामरीकरण'
  ],
  water: [
    'water', 'leak', 'leakage', 'pipe', 'pipeline', 'drain', 'drainage', 'sewage', 'gutter', 'overflow',
    'nala', 'pani', 'paani', 'पानी', 'पाणी', 'नल', 'गटार', 'गटारी'
  ],
  electricity: [
    'electr', 'power', 'light', 'lights', 'pole', 'wire', 'wires', 'transformer', 'blackout', 'outage',
    'bijli', 'current', 'khamba', 'बिजली', 'वीज', 'लाइट', 'खांब', 'वायर'
  ],
  sanitation: [
    'garbage', 'trash', 'waste', 'smell', 'sanitat', 'stink', 'litter', 'debris', 'dump',
    'kachra', 'safai', 'कचरा', 'स्वच्छता', 'घाण', 'bins', 'bin'
  ],
  noise: [
    'noise', 'speaker', 'speakers', 'loud', 'sound', 'music', 'dj', 'horn', 'horns',
    'aawaz', 'आवाज', 'ध्वनी', 'डीजे'
  ]
};

const STATUS_KEYWORDS = [
  'status', 'check', 'ticket', 'pata karo', 'kya hua', 'स्थिति', 'तिकीट', 'तिकीट नंबर'
];

const ESCALATION_KEYWORDS = [
  'human', 'person', 'officer', 'supervisor', 'operator', 'agent', 'transfer', 'connect',
  'अधिकारी', 'पर्यवेक्षक', 'इंसान', 'ऑपरेटर', 'ट्रान्सफर', 'जोडा'
];

const NEGATIVE_REGEX = /^(no|nothing|nothing\s*else|no\s*thanks|no\s*thank\s*you|nahi|nahin|kuch\s*nahi|nako|kahi\s*nahi|kahi\s*nako|nako\s*re|no\s*nako|nahi\s*nako|न|नाही|नको|काही\s*नाही|काही\s*नको|कुछ\s*नहीं|कुछ\s*नहीं\s*चाहिए|नहीं|नहीं\s*चाहिए)$/i;
const AFFIRMATIVE_REGEX = /^(yes|yeah|yes\s*please|yep|yup|haan|ha|haa|ho|hoye|हो|होय|हाँ|हा)$/i;

/**
 * Detects intent and extracts slots using Multi-Factor Confidence Fusion.
 */
async function detectIntent(transcript, contextHistory = '', sessionLanguage = 'en', sessionState = 'greeting') {
  const text = (transcript || '').trim();
  const lowerText = text.toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, "").trim();
  const lang = detectLanguage(text);

  // 1. Emergency Heuristics (Immediate Bypass)
  const matchedEmergency = EMERGENCY_KEYWORDS.find(kw => lowerText.includes(kw));
  if (matchedEmergency) {
    logger.info(`[IntentDetector] Emergency keyword matched: "${matchedEmergency}"`);
    return {
      intent: 'escalation_request',
      confidence: 1.0,
      reasoning: `Emergency keyword matched: "${matchedEmergency}"`,
      recommended_action: 'Emergency Transfer',
      needs_clarification: false,
      requires_human: true,
      subIntent: null,
      language: lang,
      summary: 'Emergency escalation triggered',
      location: null,
      citizenName: null,
      description: text
    };
  }

  // 2. Fast-Path Heuristic: State-based Yes/No to bypass LLM calls
  if (sessionState === 'detail_collection') {
    if (NEGATIVE_REGEX.test(lowerText)) {
      logger.info(`[IntentDetector] Fast-path negative matched for state detail_collection`);
      return {
        intent: 'complaint',
        confidence: 1.0,
        reasoning: 'State-based negative heuristic matched',
        recommended_action: 'Continue Conversation',
        needs_clarification: false,
        requires_human: false,
        subIntent: null,
        language: lang,
        summary: 'User said no to adding details',
        location: null,
        citizenName: null,
        description: 'no'
      };
    }
    if (AFFIRMATIVE_REGEX.test(lowerText)) {
      logger.info(`[IntentDetector] Fast-path affirmative matched for state detail_collection`);
      return {
        intent: 'complaint',
        confidence: 1.0,
        reasoning: 'State-based affirmative heuristic matched',
        recommended_action: 'Continue Conversation',
        needs_clarification: false,
        requires_human: false,
        subIntent: null,
        language: lang,
        summary: 'User said yes to adding details',
        location: null,
        citizenName: null,
        description: 'yes'
      };
    }
  }

  if (sessionState === 'followup') {
    if (NEGATIVE_REGEX.test(lowerText)) {
      logger.info(`[IntentDetector] Fast-path negative matched for state followup`);
      return {
        intent: 'farewell',
        confidence: 1.0,
        reasoning: 'State-based negative heuristic matched',
        recommended_action: 'Continue Conversation',
        needs_clarification: false,
        requires_human: false,
        subIntent: null,
        language: lang,
        summary: 'User said no to further queries',
        location: null,
        citizenName: null,
        description: 'no'
      };
    }
    if (AFFIRMATIVE_REGEX.test(lowerText)) {
      logger.info(`[IntentDetector] Fast-path affirmative matched for state followup`);
      return {
        intent: 'complaint',
        confidence: 1.0,
        reasoning: 'State-based affirmative heuristic matched',
        recommended_action: 'Continue Conversation',
        needs_clarification: false,
        requires_human: false,
        subIntent: null,
        language: lang,
        summary: 'User wants to make another complaint',
        location: null,
        citizenName: null,
        description: 'yes'
      };
    }
  }

  // 3. Fast-Path Heuristic: Greetings & Farewells
  if (lowerText.split(/\s+/).length <= 2) {
    if (GREETING_KEYWORDS.includes(lowerText)) {
      logger.info(`[IntentDetector] Heuristic greeting detected`);
      return {
        intent: 'greeting',
        confidence: 1.0,
        reasoning: 'Heuristic greeting matched',
        recommended_action: 'Continue Conversation',
        needs_clarification: false,
        requires_human: false,
        subIntent: null,
        language: lang,
        summary: 'User greeted the assistant',
        location: null,
        citizenName: null,
        description: text
      };
    }
    if (FAREWELL_KEYWORDS.includes(lowerText)) {
      logger.info(`[IntentDetector] Heuristic farewell detected`);
      return {
        intent: 'farewell',
        confidence: 1.0,
        reasoning: 'Heuristic farewell matched',
        recommended_action: 'Continue Conversation',
        needs_clarification: false,
        requires_human: false,
        subIntent: null,
        language: lang,
        summary: 'User said goodbye',
        location: null,
        citizenName: null,
        description: text
      };
    }
  }

  // 4. Keyword Rules
  let keywordIntent = 'unclear';
  let keywordSubIntent = null;
  let keywordConfidence = 0.5;

  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some(kw => lowerText.includes(kw))) {
      keywordSubIntent = cat;
      keywordIntent = 'complaint';
      keywordConfidence = 0.90;
      break;
    }
  }

  if (STATUS_KEYWORDS.some(kw => lowerText.includes(kw))) {
    keywordIntent = 'status_check';
    keywordConfidence = 0.90;
  }

  if (ESCALATION_KEYWORDS.some(kw => lowerText.includes(kw))) {
    keywordIntent = 'escalation_request';
    keywordConfidence = 0.95;
  }

  // 5. LLM Call (Structured intent & slot extraction)
  let llmIntent = keywordIntent;
  let llmConfidence = keywordConfidence;
  let llmSubIntent = keywordSubIntent;
  let location = null;
  let name = null;

  try {
    const prompt = buildIntentPrompt(text, contextHistory, sessionLanguage);
    const llmResponse = await axios.post(
      `${OLLAMA_URL}/api/generate`,
      {
        model: MODEL,
        prompt: prompt,
        stream: false,
        keep_alive: -1,
        options: {
          temperature: 0.1,
          num_predict: 80,
          num_thread: 6
        }
      },
      { timeout: 25000 }
    );

    const rawResponse = llmResponse.data?.response || '';
    logger.info(`[IntentDetector] LLM response: "${rawResponse.trim()}"`);

    // Parse the pipeline output:
    // INTENT: <intent> | CONFIDENCE: <conf> | SUBINTENT: <subintent> | LANG: <lang> | LOCATION: <loc> | NAME: <name>
    const match = rawResponse.match(/INTENT:\s*(\w+)\s*\|\s*CONFIDENCE:\s*([\d.]+)\s*\|\s*SUBINTENT:\s*([\w\s/|]+|null)\s*\|\s*LANG:\s*(\w+)\s*\|\s*LOCATION:\s*([^|]+)\s*\|\s*NAME:\s*(.*)/i);
    if (match) {
      llmIntent = match[1].toLowerCase().trim();
      llmConfidence = parseFloat(match[2]);
      const rawSub = match[3].toLowerCase().trim();
      llmSubIntent = rawSub !== 'null' ? rawSub : null;
      
      const rawLoc = match[5].trim();
      location = rawLoc !== 'null' && rawLoc !== '' ? rawLoc : null;
      
      const rawName = match[6].trim();
      name = rawName !== 'null' && rawName !== '' ? rawName : null;
    }
  } catch (err) {
    logger.error(`[IntentDetector] LLM request failed (non-fatal): ${err.message}`);
  }

  // 5.5 Robust fallback for location extraction when LLM fails or doesn't find it
  if (!location && text) {
    const locMatch = text.match(/(?:near|at|in|opposite|behind|next\s+to|beside|outside|on|जवळ|समोर|मागे|शेजारी|बाहेर|वर|पार्क|मंदिर|स्टेशन|नाका)\s+([A-Za-z0-9\u0900-\u097F\s,\-_]+)/i);
    if (locMatch) {
      const candidate = locMatch[1].trim();
      // Skip common short terms
      if (candidate.length > 2 && !['this', 'the', 'my', 'your', 'me', 'it', 'is', 'was', 'to', 'for'].includes(candidate.toLowerCase())) {
        location = candidate;
        logger.info(`[IntentDetector] Location extracted via regex fallback: "${location}"`);
      }
    }
  }

  // 5.6 Domain-specific Thane location keywords lookup
  if (!location && text) {
    const thaneKeywords = [
      'thane station', 'wagle estate', 'nitin company', 'upvan lake', 'shivaji nagar',
      'hiranandani estate', 'ghodbunder road', 'majiwada', 'kopat', 'naupada', 'koliwada',
      'kalwa', 'mumbra', 'वर्तक नगर', 'vartak nagar', 'tin hath naka', 'तीन हात नाका',
      'nitin toll plaza', 'नितिन टोल प्लाजा', 'ठाणे स्टेशन', 'वागळे इस्टेट', 'उपवन लेक', 'शिवाजी मैदान', 'shivaji maidan'
    ];
    const lowerText = text.toLowerCase();
    const matchedKeyword = thaneKeywords.find(kw => lowerText.includes(kw));
    if (matchedKeyword) {
      location = matchedKeyword;
      logger.info(`[IntentDetector] Location matched via domain-specific keywords fallback: "${location}"`);
    }
  }

  // 6. Weighted Confidence Fusion
  const w_llm = 0.40;
  const w_state = 0.25;
  const w_keyword = 0.20;
  const w_history = 0.15;

  const s_llm = llmConfidence;
  
  // State score: expects complaint category in location/details collection states
  let s_state = 0.70;
  if (sessionState === 'location_collection' && (location || llmIntent === 'complaint')) s_state = 0.95;
  if (sessionState === 'detail_collection' && llmIntent === 'complaint') s_state = 0.95;

  // Keyword score: high if keyword matches LLM intent
  let s_keyword = 0.50;
  if (llmIntent === keywordIntent && keywordIntent !== 'unclear') s_keyword = 0.95;

  // History score: expects continuation of active workflow
  let s_history = 0.60;
  if (contextHistory.includes('complaint') && llmIntent === 'complaint') s_history = 0.90;

  // Unified score
  let fused = (s_llm * w_llm) + (s_state * w_state) + (s_keyword * w_keyword) + (s_history * w_history);

  // User behavior score: degrade score if input is too short or empty
  const words = text.split(/\s+/).filter(w => w.length > 0);
  if (words.length <= 1) fused *= 0.7;

  // Normalize confidence between 0.0 and 1.0
  fused = Math.min(1.0, Math.max(0.0, fused));

  // Determine final action and human triggers
  let recommended_action = 'Continue Conversation';
  let needs_clarification = false;
  let requires_human = false;

  if (llmIntent === 'escalation_request' || ESCALATION_KEYWORDS.some(kw => lowerText.includes(kw))) {
    recommended_action = 'Escalate';
    requires_human = true;
  } else if (fused >= 0.75) {
    if (sessionState === 'detail_collection' && fused > 0.85) {
      recommended_action = 'Ticket Creation';
    } else {
      recommended_action = 'Continue Conversation';
    }
  } else if (fused >= 0.45 && fused < 0.75) {
    recommended_action = 'Ask Clarification';
    needs_clarification = true;
  } else {
    recommended_action = 'Confirm Intent';
    needs_clarification = true;
  }

  const reasoning = `Fused from: LLM=${s_llm.toFixed(2)}, State=${s_state.toFixed(2)}, Keyword=${s_keyword.toFixed(2)}, History=${s_history.toFixed(2)}`;

  logger.info(
    `[IntentDetector] Fused result: intent=${llmIntent} (${fused.toFixed(2)}) | category=${llmSubIntent} | action=${recommended_action} | reasoning=${reasoning}`
  );

  return {
    intent: llmIntent,
    confidence: fused,
    reasoning,
    recommended_action,
    needs_clarification,
    requires_human,
    subIntent: llmSubIntent,
    language: lang,
    summary: text.slice(0, 50),
    location,
    citizenName: name,
    description: text
  };
}

module.exports = { detectIntent };




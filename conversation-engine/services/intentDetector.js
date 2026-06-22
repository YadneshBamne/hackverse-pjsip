'use strict';

/**
 * services/intentDetector.js
 * Detects the caller's intent by querying the Ollama LLM or using fast local heuristics.
 * Returns a structured intent result.
 */

const axios = require('axios');
const { buildIntentPrompt } = require('../prompts/intent');
const { detectLanguage } = require('./languageDetector');
const logger = require('../utils/logger');

const OLLAMA_URL = 'http://llm:11434';
const MODEL = process.env.OLLAMA_INTENT_MODEL || process.env.OLLAMA_MODEL || 'qwen2.5:0.5b';
const INTENT_TIMEOUT_MS = 15000; // 15s — accounts for cold model load on CPU

const GREETING_KEYWORDS = [
  'hello', 'hi', 'hey', 'good morning', 'good afternoon', 'good evening',
  'namaste', 'namaskar', 'pranam', 'hola',
  'नमस्ते', 'नमस्कार', 'प्रणाम', 'हे'
];

const FAREWELL_KEYWORDS = [
  'bye', 'goodbye', 'thank you', 'thanks', 'alvida', 'shukriya', 'ok bye',
  'बाय', 'धन्यवाद', 'थँक्यू', 'शुक्रिया', 'अलविदा'
];

const FALLBACK_INTENT = {
  intent: 'unclear',
  confidence: 0.0,
  subIntent: null,
  language: 'en',
  summary: 'Could not determine intent',
};

/**
 * Detects the intent of the user's latest utterance.
 * Bypasses LLM for simple greetings/farewells to save latency.
 */
async function detectIntent(
  transcript,
  contextHistory = '',
  sessionLanguage = 'en'
) {
  const cleanText = (transcript || '').trim().toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, "");

  // --- Heuristic Fast Path: Greetings ---
  if (cleanText.split(/\s+/).length <= 2 && GREETING_KEYWORDS.includes(cleanText)) {
    const lang = detectLanguage(transcript);
    logger.info(`[IntentDetector] Fast-path greeting detected (lang: ${lang})`);
    return {
      intent: 'greeting',
      confidence: 1.0,
      subIntent: null,
      language: lang,
      summary: 'User greeted the assistant',
    };
  }

  // --- Heuristic Fast Path: Farewells ---
  if (cleanText.split(/\s+/).length <= 2 && FAREWELL_KEYWORDS.includes(cleanText)) {
    const lang = detectLanguage(transcript);
    logger.info(`[IntentDetector] Fast-path farewell detected (lang: ${lang})`);
    return {
      intent: 'farewell',
      confidence: 1.0,
      subIntent: null,
      language: lang,
      summary: 'User said goodbye or thank you',
    };
  }

  // --- LLM Path: Complex Utterances ---
  const prompt = buildIntentPrompt(transcript, contextHistory, sessionLanguage);

  try {
    const response = await axios.post(
      `${OLLAMA_URL}/api/generate`,
      {
        model: MODEL,
        prompt,
        stream: false,
        options: {
          temperature: 0.1,
          num_predict: 25, // Extremely small token generation for speed
        },
      },
      {
        timeout: INTENT_TIMEOUT_MS,
        headers: { 'Content-Type': 'application/json' },
      }
    );

    const rawText = response.data?.response || '';
    logger.debug(`[IntentDetector] Raw LLM response: ${rawText.trim()}`);

    // Parse format: INTENT: x | CONFIDENCE: y | SUBINTENT: z | LANG: w
    const regex = /INTENT:\s*(\w+)\s*\|\s*CONFIDENCE:\s*([\d.]+)\s*\|\s*SUBINTENT:\s*([\wnull]+)\s*\|\s*LANG:\s*(\w+)/i;
    const match = rawText.match(regex);

    if (match) {
      const intent = match[1].toLowerCase();
      const confidence = parseFloat(match[2]);
      const subIntent = match[3].toLowerCase() === 'null' ? null : match[3].toLowerCase();
      const language = match[4].toLowerCase();

      logger.debug(
        `[IntentDetector] Parsed: intent=${intent} confidence=${confidence} subIntent=${subIntent} lang=${language}`
      );

      return {
        intent: intent === 'null' ? 'unclear' : intent,
        confidence: isNaN(confidence) ? 0.5 : confidence,
        subIntent: subIntent === 'null' ? null : subIntent,
        language: ['en', 'hi', 'mr'].includes(language) ? language : sessionLanguage,
        summary: transcript.slice(0, 50),
      };
    }

    logger.warn('[IntentDetector] Response pattern did not match regex parser, trying fallback substring search');
    
    // Fallback simple parsing
    const lowerRaw = rawText.toLowerCase();
    let detectedIntent = 'unclear';
    const VALID_INTENTS = ['complaint', 'information_request', 'feedback', 'survey_response', 'escalation_request', 'appointment_request', 'greeting', 'farewell'];
    for (const val of VALID_INTENTS) {
      if (lowerRaw.includes(val)) {
        detectedIntent = val;
        break;
      }
    }

    // If we can't parse at all, try to infer from the transcript itself
    if (detectedIntent === 'unclear') {
      const lowerTranscript = transcript.toLowerCase();
      if (lowerTranscript.includes('complaint') || lowerTranscript.includes('problem') ||
          lowerTranscript.includes('issue') || lowerTranscript.includes('broken') ||
          lowerTranscript.includes('shikayat') || lowerTranscript.includes('samasya') ||
          /\u0936\u093f\u0915\u093e\u092f\u0924|\u0938\u092e\u0938\u094d\u092f\u093e|\u0926\u093f\u0915\u094d\u0915\u0924/.test(transcript)) {
        detectedIntent = 'complaint';
      } else if (lowerTranscript.includes('help') || lowerTranscript.includes('information') ||
                 lowerTranscript.includes('madad') || lowerTranscript.includes('jaankari') ||
                 /\u0938\u0939\u093e\u092f\u0924\u093e|\u091c\u093e\u0928\u0915\u093e\u0930\u0940|\u092e\u0926\u0926/.test(transcript)) {
        detectedIntent = 'information_request';
      }
    }

    return {
      intent: detectedIntent,
      confidence: detectedIntent === 'unclear' ? 0.4 : 0.65,
      subIntent: lowerRaw.includes('road') ? 'road' : (lowerRaw.includes('water') ? 'water' : (lowerRaw.includes('electricity') ? 'electricity' : null)),
      language: detectLanguage(transcript),
      summary: transcript.slice(0, 50),
    };

  } catch (err) {
    if (err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
      logger.warn('[IntentDetector] Ollama timeout — returning fallback intent');
    } else {
      logger.error(`[IntentDetector] Error: ${err.message}`);
    }
    return { ...FALLBACK_INTENT };
  }
}

module.exports = { detectIntent };

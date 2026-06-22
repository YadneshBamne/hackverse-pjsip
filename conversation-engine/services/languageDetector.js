'use strict';

/**
 * services/languageDetector.js
 * Lightweight heuristic language detection — no external libraries.
 * Detects English, Hindi, and Marathi from text using Unicode ranges
 * and Marathi-specific vocabulary markers.
 *
 * RAM-efficient: pure JavaScript, zero dependencies.
 */

// ── Marathi-specific vocabulary markers ────────────────────────────────────────
// These words/particles appear in Marathi but NOT (or rarely) in Hindi.
const MARATHI_MARKERS = [
  'आहे',   // is/are (Marathi "ahe")
  'आहात',  // you are (Marathi)
  'आपण',   // you/we (Marathi formal)
  'तुम्ही', // you (Marathi)
  'करा',   // do (Marathi imperative)
  'सांगा',  // tell (Marathi)
  'नाही',  // no/not (Marathi)
  'होय',   // yes (Marathi)
  'कसे',   // how (Marathi)
  'काय',   // what (Marathi)
  'मला',   // to me (Marathi)
  'तुला',  // to you (Marathi)
  'हे',    // this (Marathi)
  'ते',    // that (Marathi)
  'आम्ही', // we (Marathi)
  'करतो',  // do (Marathi)
  'झाले',  // happened (Marathi)
  'मराठी', // Marathi language itself
];

// Devanagari Unicode block: U+0900–U+097F
const DEVANAGARI_RE = /[\u0900-\u097F]/;

/**
 * Detects the language of the given text.
 * Returns 'en', 'hi', or 'mr'.
 *
 * Algorithm:
 * 1. If no Devanagari characters → English (en)
 * 2. If Devanagari detected → check for Marathi-specific markers
 *    - If ≥1 Marathi marker found → Marathi (mr)
 *    - Else → Hindi (hi)
 *
 * @param {string} text - Input text to detect language from
 * @returns {'en'|'hi'|'mr'} Detected language code
 */
function detectLanguage(text) {
  if (!text || typeof text !== 'string') return 'en';

  const trimmed = text.trim();
  if (!trimmed) return 'en';

  // Step 1: Check for Devanagari script
  if (!DEVANAGARI_RE.test(trimmed)) {
    return 'en';
  }

  // Step 2: Devanagari detected — distinguish Marathi vs Hindi
  const hasMarathiMarker = MARATHI_MARKERS.some((marker) =>
    trimmed.includes(marker)
  );

  if (hasMarathiMarker) {
    return 'mr';
  }

  // Default Devanagari → Hindi
  return 'hi';
}

module.exports = { detectLanguage };

'use strict';

/**
 * prompts/intent.js
 * Optimized prompt template for fast plain-text intent classification via LLM.
 */

function buildIntentPrompt(transcript, contextHistory = '', sessionLang = 'en') {
  const contextSection = contextHistory
    ? `\nConversation history:\n${contextHistory}\n`
    : '';

  return `You are a municipal helpline classification and slot extraction system. Analyze the user's latest message and classify it.
Output EXACTLY in this format:
INTENT: <greeting/complaint/information_request/farewell/unclear> | CONFIDENCE: <0.0-1.0> | SUBINTENT: <road/water/electricity/sanitation/noise/other/null> | LANG: <en/hi/mr> | LOCATION: <extracted location/landmark/house number or null> | NAME: <extracted citizen name or null>

Rules:
- Output only that single line. No prose, no markdown, no explanation.
- Keep CONFIDENCE between 0.0 and 1.0. Use low confidence (< 0.4) if the text is ambiguous.
- SUBINTENT is null unless the intent is complaint or information_request. If it is a complaint, choose from: road, water, electricity, sanitation, noise, other.
- Detect LANG from the words used: en (English/Latin), hi (Hindi/Devanagari), mr (Marathi/Devanagari).
- Extract any physical location, street, landmark, or house number mentioned in the latest message or history into LOCATION (else null).
- Extract the citizen's name if they mention their name (e.g., "I am Rahul" or "Rahul speaking") into NAME (else null).
${contextSection}
Latest user message: "${transcript}"
Session language hint: ${sessionLang}

Output:`;
}

module.exports = { buildIntentPrompt };

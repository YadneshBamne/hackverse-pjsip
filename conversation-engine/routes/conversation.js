'use strict';

/**
 * routes/conversation.js
 * Core conversation loop routes:
 *   POST /session/start         — Initialise a new call session, play greeting
 *   POST /conversation/transcript — Process a caller utterance, run AI pipeline
 *   POST /session/end           — Close session, trigger async summarisation
 *   GET  /session/:sessionId    — Retrieve full session document
 *
 * Shared constants:
 *   - Ollama URL:   http://llm:11434
 *   - TTS URL:      http://tts:5500
 *   - Max tokens:   80 (num_predict for response generation)
 *   - LLM model:    qwen2.5:3b
 */

const express = require('express');
const axios = require('axios');
const router = express.Router();

const sessionManager = require('../services/sessionManager');
const intentDetector = require('../services/intentDetector');
const escalationManager = require('../services/escalationManager');
const grievanceExtractor = require('../services/grievanceExtractor');
const callSummarizer = require('../services/callSummarizer');
const analyticsAggregator = require('../services/analyticsAggregator');
const { detectLanguage } = require('../services/languageDetector');
const systemPrompts = require('../prompts/system');
const logger = require('../utils/logger');

const OLLAMA_URL = 'http://llm:11434';
const TTS_URL = 'http://tts:5500';
const MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:0.5b';
const INTENT_MODEL = process.env.OLLAMA_INTENT_MODEL || 'qwen2.5:0.5b';
const MAX_TOKENS = parseInt(process.env.OLLAMA_MAX_TOKENS) || 150;
const LLM_TIMEOUT_MS = 45000;  // 45s — accounts for cold model load (~8s) + generation
const TTS_TIMEOUT_MS = 10000;
const LOW_CONFIDENCE_THRESHOLD = 0.25;

// ── Hardcoded greeting texts (instant playback, no LLM) ──────────────────────
const GREETINGS = {
  en: 'Hello! Welcome to the Government Helpline. How can I assist you today?',
  hi: 'नमस्ते! सरकारी हेल्पलाइन में आपका स्वागत है। मैं आपकी कैसे मदद कर सकता हूँ?',
  mr: 'नमस्कार! शासकीय हेल्पलाइनमध्ये आपले स्वागत आहे. मी आपली कशी मदत करू शकतो?',
};

/**
 * Calls TTS service to synthesize text and returns the WAV file path.
 * Returns null on failure (caller should handle gracefully).
 *
 * @param {string} text
 * @param {string} language
 * @param {string} sessionId
 * @param {number} turnId
 * @returns {Promise<string|null>} wavPath
 */
async function synthesizeSpeech(text, language, sessionId, turnId) {
  try {
    const response = await axios.post(
      `${TTS_URL}/synthesize`,
      { text, language, sessionId, turnId },
      { timeout: TTS_TIMEOUT_MS, headers: { 'Content-Type': 'application/json' } }
    );
    return response.data?.wavPath || response.data?.wav_path || null;
  } catch (err) {
    logger.error(`[Conversation] TTS synthesis failed: ${err.message}`);
    return null;
  }
}

/**
 * Generates an LLM response for the given conversation context.
 *
 * @param {string} systemPrompt - Language-appropriate system prompt
 * @param {string} context      - Last N turns as formatted text
 * @param {string} userMessage  - Latest caller utterance
 * @returns {Promise<string>} LLM response text
 */
async function generateLLMResponse(systemPrompt, context, userMessage, language = 'en') {
  // Language instruction appended to ensure the LLM answers in the correct language
  const langInstructions = {
    hi: 'IMPORTANT: Respond ONLY in Hindi (Devanagari script). Do not use English.',
    mr: 'IMPORTANT: Respond ONLY in Marathi (Devanagari script). Do not use English.',
    en: 'IMPORTANT: Respond in clear, simple English.',
  };
  const langInstruction = langInstructions[language] || langInstructions.en;

  // Build the full prompt: system + language instruction + history + latest user message
  const fullPrompt = [
    systemPrompt,
    '',
    langInstruction,
    '',
    context ? `Conversation so far:\n${context}` : '',
    '',
    `Caller: ${userMessage}`,
    'Assistant:',
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .trim();

  const response = await axios.post(
    `${OLLAMA_URL}/api/generate`,
    {
      model: MODEL,
      prompt: fullPrompt,
      stream: false,
      options: {
        temperature: 0.5,
        num_predict: MAX_TOKENS,
        stop: ['\nCaller:', '\nUser:', '\n\n', 'Caller:', 'User:'],
      },
    },
    {
      timeout: LLM_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/json' },
    }
  );

  const text =
    response.data?.response || response.data?.message?.content || '';
  return text.trim();
}

// ────────────────────────────────────────────────────────────────────────────────
// POST /session/start
// Initialises a new call session and plays a language-appropriate greeting.
// ────────────────────────────────────────────────────────────────────────────────
router.post('/session/start', async (req, res) => {
  const { sessionId, callerId, channelId } = req.body;

  if (!sessionId || !callerId || !channelId) {
    return res.status(400).json({ error: 'sessionId, callerId, and channelId are required' });
  }

  try {
    // Default to English; language will update after first transcript
    const language = 'en';

    const session = await sessionManager.createSession(
      sessionId,
      callerId,
      channelId,
      language
    );

    // Record analytics
    await analyticsAggregator.recordCallStart();

    // Synthesize greeting
    const greetingText = GREETINGS[language];
    const wavPath = await synthesizeSpeech(greetingText, language, sessionId, 0);

    // Add greeting as assistant turn
    await sessionManager.addTurn(sessionId, 'assistant', greetingText, 'greeting', 1.0, language);

    logger.info(`[Conversation] Session started: ${sessionId} | caller: ${callerId} | channel: ${channelId}`);

    return res.json({
      sessionId,
      greetingWav: wavPath,
      language,
      greetingText,
    });
  } catch (err) {
    logger.error(`[Conversation] POST /session/start error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to start session', details: err.message });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// POST /conversation/transcript
// Main conversation loop: processes caller transcript through the full AI pipeline.
// ────────────────────────────────────────────────────────────────────────────────
router.post('/conversation/transcript', async (req, res) => {
  const { sessionId, transcript, language: bodyLanguage, isFinal } = req.body;

  if (!sessionId || !transcript) {
    return res.status(400).json({ error: 'sessionId and transcript are required' });
  }

  try {
    // 1. Retrieve session
    const session = await sessionManager.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: `Session not found: ${sessionId}` });
    }
    if (session.status !== 'active') {
      return res.status(409).json({ error: `Session ${sessionId} is not active (status: ${session.status})` });
    }

    // 2. Detect / update language
    const detectedLang = detectLanguage(transcript);
    
    // Check if the Latin script transcript contains any Hinglish/transliterated words
    let language = 'en';
    if (detectedLang !== 'en') {
      language = detectedLang;
    } else {
      const lowerTranscript = transcript.toLowerCase();
      const HINGLISH_MARKERS = [
        'samasya', 'kharab', 'paani', 'pani', 'sadak', 'bijli', 'shikayat', 'darj', 
        'karna', 'karo', 'karne', 'hoon', 'mera', 'meri', 'mere', 'mujhe', 'raha', 'rha', 
        'ahe', 'ahet', 'sanga', 'mala', 'tula', 'maza', 'mazya', 'takrar', 'takraar'
      ];
      
      const containsHinglish = HINGLISH_MARKERS.some(marker => {
        const regex = new RegExp(`\\b${marker}\\b`, 'i');
        return regex.test(lowerTranscript);
      });
      
      if (containsHinglish) {
        language = (bodyLanguage === 'mr' || session.language === 'mr') ? 'mr' : 'hi';
      } else {
        language = 'en';
      }
    }

    const languageSwitched = session.language && language !== session.language;

    if (language !== session.language) {
      session.language = language;
      await session.save();
      logger.info(`[Conversation] Language updated to '${language}' for session ${sessionId}`);
    }

    // 3. Get conversation context
    const contextString = await sessionManager.getContextString(sessionId);

    // 4. Check for explicit escalation keywords BEFORE LLM (fast path)
    // Pass intent='none' and confidence=1.0 so only keyword matching can trigger here
    const keywordCheck = escalationManager.shouldEscalate(transcript, 'none', 1.0, session);
    if (keywordCheck.escalate) {
      await escalationManager.triggerEscalation(sessionId, session.channelId, keywordCheck.reason);
      return res.json({
        action: 'escalate',
        reason: keywordCheck.reason,
        sessionId,
      });
    }

    // 5. Detect intent via LLM
    const intentResult = await intentDetector.detectIntent(
      transcript,
      contextString,
      language
    );
    const { intent, confidence, subIntent, summary } = intentResult;

    // Record intent for analytics (fire-and-forget)
    analyticsAggregator.recordIntent(analyticsAggregator.todayKey(), intent).catch(() => {});

    // 6. Update consecutive low-confidence counter
    if (confidence < LOW_CONFIDENCE_THRESHOLD) {
      session.consecutiveLowConfidence = (session.consecutiveLowConfidence || 0) + 1;
    } else {
      session.consecutiveLowConfidence = 0;
    }
    await session.save();

    // 7. Check confidence-based escalation
    const confidenceCheck = escalationManager.shouldEscalate(
      transcript,
      intent,
      confidence,
      session
    );
    if (confidenceCheck.escalate) {
      await escalationManager.triggerEscalation(
        sessionId,
        session.channelId,
        confidenceCheck.reason
      );
      return res.json({
        action: 'escalate',
        reason: confidenceCheck.reason,
        intent,
        sessionId,
      });
    }

    // 8. Add user turn to session
    await sessionManager.addTurn(sessionId, 'user', transcript, intent, confidence, language);

    // Refresh context after adding user turn
    const updatedContext = await sessionManager.getContextString(sessionId);

    // 9. Generate LLM response
    const systemPrompt = systemPrompts[language] || systemPrompts.en;
    let responseText;

    // Fast-path: instant canned responses for greetings/farewells (no LLM needed)
    const FAST_RESPONSES = {
      greeting: {
        en: 'Hello! How can I help you today? Please tell me about your concern.',
        hi: 'नमस्ते! मैं आपकी कैसे मदद कर सकता हूँ? कृपया अपनी समस्या बताएं।',
        mr: 'नमस्कार! मी आपली कशी मदत करू शकतो? कृपया तुमची समस्या सांगा.',
      },
      farewell: {
        en: 'Thank you for calling. Have a great day!',
        hi: 'कॉल करने के लिए धन्यवाद। आपका दिन शुभ हो!',
        mr: 'कॉल केल्याबद्दल धन्यवाद. तुमचा दिवस चांगला जाऊ दे!',
      },
    };

    if (FAST_RESPONSES[intent]) {
      const userTurns = session.turns.filter(t => t.role === 'user');
      if (intent === 'farewell' && userTurns.length <= 1) {
        logger.warn(`[Conversation] Ignored fast-path farewell on first user turn (likely Whisper hallucination). Falling back to LLM response.`);
        try {
          let translatedContext = '';
          if (!languageSwitched) {
            // Re-format updatedContext for the current language to avoid mixing scripts in LLM history
            const contextLines = updatedContext.split('\n');
            translatedContext = contextLines.map(line => {
              if (line.trim() === '') return line;
              if (language === 'hi') {
                if (line.includes(GREETINGS.en)) {
                  return line.replace(GREETINGS.en, GREETINGS.hi);
                }
              } else if (language === 'mr') {
                if (line.includes(GREETINGS.en)) {
                  return line.replace(GREETINGS.en, GREETINGS.mr);
                }
              }
              return line;
            }).join('\n');
          } else {
            logger.info(`[Conversation] Language switch detected from previous turns. Clearing history context for this turn to prevent LLM script confusion.`);
          }

          responseText = await generateLLMResponse(systemPrompt, translatedContext, transcript, language);
        } catch (llmErr) {
          logger.error(`[Conversation] LLM generation fallback failed: ${llmErr.message}`);
          const fallbacks = {
            en: 'I understand your concern. Could you please provide more details so I can help you better?',
            hi: 'मैं आपकी समस्या समझ रहा हूँ। क्या आप कृपया थोड़ा और विवरण दे सकते हैं ताकि मैं बेहतर मदद कर सकूँ?',
            mr: 'मला तुमची समस्या समजत आहे. तुम्ही कृपया अधिक तपशील देऊ शकता का जेणेकरून मी अधिक चांगल्या प्रकारे मदत करू शकेन?',
          };
          responseText = fallbacks[language] || fallbacks.en;
        }
      } else {
        responseText = FAST_RESPONSES[intent][language] || FAST_RESPONSES[intent].en;
        logger.info(`[Conversation] Fast-path response for intent '${intent}' (lang: ${language})`);
      }
    } else {
      try {
        let translatedContext = '';
        if (!languageSwitched) {
          // Re-format updatedContext for the current language to avoid mixing scripts in LLM history
          const contextLines = updatedContext.split('\n');
          translatedContext = contextLines.map(line => {
            if (line.trim() === '') return line;
            if (language === 'hi') {
              if (line.includes(GREETINGS.en)) {
                return line.replace(GREETINGS.en, GREETINGS.hi);
              }
            } else if (language === 'mr') {
              if (line.includes(GREETINGS.en)) {
                return line.replace(GREETINGS.en, GREETINGS.mr);
              }
            }
            return line;
          }).join('\n');
        } else {
          logger.info(`[Conversation] Language switch detected from previous turns. Clearing history context for this turn to prevent LLM script confusion.`);
        }

        responseText = await generateLLMResponse(systemPrompt, translatedContext, transcript, language);
      } catch (llmErr) {
        logger.error(`[Conversation] LLM generation failed: ${llmErr.message}`);
        // Fallback responses for each language — give a useful message, not a transfer
        const fallbacks = {
          en: 'I understand your concern. Could you please provide more details so I can help you better?',
          hi: 'मैं आपकी समस्या समझ रहा हूँ। क्या आप कृपया थोड़ा और विवरण दे सकते हैं ताकि मैं बेहतर मदद कर सकूँ?',
          mr: 'मला तुमची समस्या समजत आहे. तुम्ही कृपया अधिक तपशील देऊ शकता का जेणेकरून मी अधिक चांगल्या प्रकारे मदत करू शकेन?',
        };
        responseText = fallbacks[language] || fallbacks.en;
      }
    }

    if (!responseText) {
      responseText = GREETINGS[language] || GREETINGS.en;
    }

    // 10. Add assistant turn
    const updatedSession = await sessionManager.addTurn(
      sessionId,
      'assistant',
      responseText,
      null,
      null,
      language
    );

    // 11. Synthesize response via TTS
    // segregate voice models dynamically based on script so each speaks to its allotted work
    let ttsLanguage = language;
    if (!/[\u0900-\u097F]/.test(responseText)) {
      ttsLanguage = 'en';
    } else {
      ttsLanguage = language === 'mr' ? 'mr' : 'hi';
    }

    const wavPath = await synthesizeSpeech(
      responseText,
      ttsLanguage,
      sessionId,
      updatedSession.turns.length
    );

    // Play the response WAV on the caller's channel by notifying the backend
    if (wavPath) {
      try {
        const backendUrl = process.env.BACKEND_URL || 'http://backend:3000';
        await axios.post(
          `${backendUrl}/api/call/play`,
          {
            channelId: session.channelId,
            wavPath
          },
          { timeout: 5000 }
        );
        logger.info(`[Conversation] Play request sent to backend for channel ${session.channelId} | WAV: ${wavPath}`);
      } catch (playErr) {
        logger.error(`[Conversation] Failed to send play request to backend: ${playErr.message}`);
      }
    }

    // 12. Async grievance extraction if complaint with high confidence
    if (
      (intent === 'complaint' || subIntent) &&
      confidence > 0.7 &&
      session.complaintStatus === 'none'
    ) {
      const fullTranscript = updatedSession.turns
        .map((t) => `${t.role === 'user' ? 'Caller' : 'AI Agent'}: ${t.text}`)
        .join('\n');

      // Update complaintStatus to 'captured' immediately to avoid duplicate attempts
      await sessionManager.getSession(sessionId).then(async (s) => {
        if (s && s.complaintStatus === 'none') {
          s.complaintStatus = 'captured';
          await s.save();
        }
      });

      // Fire-and-forget grievance extraction
      grievanceExtractor.extractGrievance(sessionId, fullTranscript)
        .then((grievance) => {
          if (grievance) {
            analyticsAggregator.recordCategory(
              analyticsAggregator.todayKey(),
              grievance.category
            ).catch(() => {});
          }
        })
        .catch((err) => logger.error(`[Conversation] Grievance extraction error: ${err.message}`));
    }

    logger.info(
      `[Conversation] Transcript processed | session: ${sessionId} | intent: ${intent} | confidence: ${confidence?.toFixed(2)} | lang: ${language}`
    );

    return res.json({
      action: 'continue',
      responseWav: wavPath,
      responseText,
      intent,
      subIntent,
      confidence,
      language,
      sessionId,
    });
  } catch (err) {
    logger.error(`[Conversation] POST /conversation/transcript error: ${err.message}`, { stack: err.stack });
    return res.status(500).json({ error: 'Internal server error', details: err.message });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// POST /session/end
// Closes the session, triggers async summarisation and final grievance extraction.
// ────────────────────────────────────────────────────────────────────────────────
router.post('/session/end', async (req, res) => {
  const { sessionId } = req.body;

  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  try {
    const session = await sessionManager.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: `Session not found: ${sessionId}` });
    }

    // Close session in MongoDB (calculate duration)
    const closedSession = await sessionManager.closeSession(sessionId, {
      status: session.status === 'escalated' ? 'escalated' : 'completed',
    });

    // Record analytics (fire-and-forget)
    analyticsAggregator.recordCallEnd(closedSession).catch(() => {});

    // Async: summarize call
    callSummarizer.summarizeCall(sessionId).catch((err) =>
      logger.error(`[Conversation] Summarization error for ${sessionId}: ${err.message}`)
    );

    // Async: attempt grievance extraction if not already done
    if (closedSession.complaintStatus === 'none') {
      const fullTranscript = closedSession.turns
        .map((t) => `${t.role === 'user' ? 'Caller' : 'AI Agent'}: ${t.text}`)
        .join('\n');
      grievanceExtractor.extractGrievance(sessionId, fullTranscript).catch((err) =>
        logger.error(`[Conversation] Final grievance extraction error: ${err.message}`)
      );
    }

    logger.info(`[Conversation] Session ended: ${sessionId} | duration: ${closedSession.duration}s`);

    return res.json({
      success: true,
      sessionId,
      duration: closedSession.duration,
      status: closedSession.status,
    });
  } catch (err) {
    logger.error(`[Conversation] POST /session/end error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to end session', details: err.message });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /session/:sessionId
// Returns the full session document.
// ────────────────────────────────────────────────────────────────────────────────
router.get('/session/:sessionId', async (req, res) => {
  const { sessionId } = req.params;

  try {
    const session = await sessionManager.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: `Session not found: ${sessionId}` });
    }
    return res.json(session);
  } catch (err) {
    logger.error(`[Conversation] GET /session/:id error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to retrieve session' });
  }
});

module.exports = router;

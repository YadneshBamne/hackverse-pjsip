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
const { RESPONSE_PLANNER_PROMPT } = require('../prompts/responsePlanner');
const logger = require('../utils/logger');

const CallerProfile = require('../models/CallerProfile');
const Session = require('../models/Session');
const Grievance = require('../models/Grievance');
const { searchKnowledge } = require('../services/qdrantClient');
const { calculatePriority } = require('../services/priorityEngine');
const { checkSafety } = require('../services/safetyLayer');
const { handleWorkflow } = require('../services/taskManager');
const { generateHandoffBrief } = require('../services/generateHandoff');
const websocket = require('../services/websocket');
const Notification = require('../models/Notification');

const OLLAMA_URL = 'http://llm:11434';
const TTS_URL = 'http://tts:5500';
const MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:0.5b';
const MAX_TOKENS = parseInt(process.env.OLLAMA_MAX_TOKENS) || 150;
const LLM_TIMEOUT_MS = 60000;   // increased: 60s for cold model load
const TTS_TIMEOUT_MS = 20000;   // increased: 20s for Piper first-load
const LOW_CONFIDENCE_THRESHOLD = 0.25;

const NEGATIVE_REGEX = /^(no|nothing|nothing\s*else|no\s*thanks|no\s*thank\s*you|nahi|nahin|kuch\s*nahi|nako|kahi\s*nahi|kahi\s*nako|nako\s*re|no\s*nako|nahi\s*nako|न|नाही|नको|काही\s*नाही|काही\s*नको|कुछ\s*नहीं|कुछ\s*नहीं\s*चाहिए|नहीं|नहीं\s*चाहिए)$/i;
const AFFIRMATIVE_REGEX = /^(yes|yeah|yes\s*please|yep|yup|haan|ha|haa|ho|hoye|हो|होय|हाँ|हा)$/i;

// Prometheus Metrics Store
const metrics = {
  callsTotal: 0,
  callsActive: 0,
  asrLatencySum: 0,
  asrLatencyCount: 0,
  llmLatencySum: 0,
  llmLatencyCount: 0,
  ttsLatencySum: 0,
  ttsLatencyCount: 0,
};

// Emergency Categories and Keywords
const EMERGENCY_REGEX = {
  fire: /(आग|जल रहा|fire|burning|smoke|धुआं)/i,
  medical: /(hospital|अस्पताल|ambulance|एम्बुलेंस|accident|चोट|accident|अपघात)/i,
  electrocution: /(electricity spark|current|बिजली का झटका|वायर टूटा|sparking|शॉर्ट सर्किट)/i,
  water_contamin: /(जहर|poison|chemical water|केमिकल पानी|गंदा पानी पीकर बीमार)/i,
  violence: /(fight|मारपीट|दंगा|danga|खून|blood)/i
};

/**
 * Checks caller input for active emergency markers.
 */
async function checkEmergency(text, session) {
  // 1. Fast-path regex check
  for (const [category, regex] of Object.entries(EMERGENCY_REGEX)) {
    if (regex.test(text)) {
      return { isEmergency: true, category };
    }
  }

  // 2. Slow-path LLM check
  const lowerText = text.toLowerCase();
  const emergencyKeywords = ['emergency', 'danger', 'hazard', 'crisis', 'accident', 'khatra', 'mushkil', 'madad'];
  const hasKeyword = emergencyKeywords.some(kw => lowerText.includes(kw));
  if (!hasKeyword) {
    return { isEmergency: false, category: 'None' };
  }

  try {
    const prompt = `Determine if the citizen's message reports an active emergency. Emergency categories: Fire, Medical Emergency, Accident, Crime, Violence, Flood, Electrocution, Water Contamination. If it is NOT an emergency, classify it as "None". Respond with ONLY a valid JSON object matching format: {"isEmergency": true, "category": "Fire"}\n\nUtterance: "${text}"\nOutput:`;
    const response = await axios.post(`${OLLAMA_URL}/api/generate`, {
      model: MODEL,
      prompt: prompt,
      stream: false,
      format: 'json',
      keep_alive: -1,
      options: {
        temperature: 0.1,
        num_predict: 50,
        num_thread: 6
      }
    }, { timeout: 3500 });

    const data = JSON.parse((response.data?.response || '{}').trim());
    if (data.isEmergency && data.category && data.category !== 'None') {
      if (data.category === 'Water Contamination' || data.category.toLowerCase().includes('water')) {
        const threatKeywords = ['poison', 'toxic', 'chemical', 'sick', 'vomit', 'hospital', 'die', 'death', 'kill'];
        const hasThreat = threatKeywords.some(kw => lowerText.includes(kw));
        if (!hasThreat) {
          return { isEmergency: false, category: 'None' };
        }
      }
      return { isEmergency: true, category: data.category };
    }
  } catch (err) {
    logger.debug(`[Emergency] LLM check failed (non-fatal): ${err.message}`);
  }

  return { isEmergency: false, category: 'None' };
}

/**
 * Classifies caller turn sentiment using the local Qwen LLM.
 */
async function classifySentiment(text, language = 'en') {
  if (!text || text.trim() === '') return 'Neutral';
  const clean = text.toLowerCase();
  
  // Fast offline heuristic mapping to save LLM calls
  const angryKeywords = ['angry', 'worst', 'bad', 'shame', 'useless', 'nonsense', 'furious', 'irritated', 'kharab', 'bakwas', 'shikayat', 'खराब', 'बकवास', 'शिकायत', 'त्रास', 'त्रासदायक'];
  const urgentKeywords = ['urgent', 'emergency', 'fast', 'quick', 'asap', 'turant', 'jaldi', 'तात्काळ', 'लवकर', 'तुरंत', 'जल्दी'];
  const happyKeywords = ['happy', 'good', 'nice', 'great', 'thank', 'dhanyawad', 'shukriya', 'आभारी', 'धन्यवाद', 'शुक्रिया'];
  
  if (angryKeywords.some(kw => clean.includes(kw))) return 'Frustrated';
  if (urgentKeywords.some(kw => clean.includes(kw))) return 'Urgent';
  if (happyKeywords.some(kw => clean.includes(kw))) return 'Happy';
  
  return 'Neutral';
}

// Hardcoded greeting texts (instant playback, no LLM)
const GREETINGS = {
  en: 'Hello! Welcome to the Government Helpline. How can I assist you today?',
  hi: 'नमस्ते! सरकारी हेल्पलाइन में आपका स्वागत है। मैं आपकी कैसे मदद कर सकती हूँ?',
  mr: 'नमस्कार! शासकीय हेल्पलाइनमध्ये आपले स्वागत आहे. मी आपली कशी मदत करू शकते?',
};

/**
 * Calls TTS service to synthesize text and returns the WAV file path.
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
 * Verifies that the LLM response is factually grounded in the RAG-injected context.
 * IMPORTANT: Only applies when kbContext is present AND response references specific scheme/service terms.
 * Returns a warning string if potentially hallucinating, null if clean.
 * Does NOT block the response — caller decides what to do with the warning.
 */
function verifyFactualAccuracy(responseText, enhancedSystemPrompt, contextHistory) {
  if (!enhancedSystemPrompt || !contextHistory) return null;

  // Only check key named entities (schemes, services) — never block on numbers alone
  const keyTerms = [
    'Lado Laxmi', 'Awas Yojana', 'PM Kisan', 'MNREGA', 'Ayushman',
    'Tehsildar', 'Birth Certificate', 'Death Certificate', 'Ration Card'
  ];
  const searchSpace = (enhancedSystemPrompt + '\n' + (contextHistory || '')).toLowerCase();

  for (const term of keyTerms) {
    if (
      responseText.toLowerCase().includes(term.toLowerCase()) &&
      !searchSpace.includes(term.toLowerCase())
    ) {
      logger.warn(`[Hallucination Check] Response may hallucinate key term "${term}" — not in RAG context.`);
      return `hallucinated_term:${term}`;
    }
  }
}

async function recordLatencyEvent(sessionId, channelId, eventName, metadata = {}) {
  try {
    const LatencyTimeline = require('../models/LatencyTimeline');
    await LatencyTimeline.findOneAndUpdate(
      { sessionId },
      { 
        $setOnInsert: { channelId },
        $push: { events: { name: eventName, timestamp: new Date(), metadata } }
      },
      { upsert: true }
    );
  } catch (err) {
    logger.debug(`[LatencyProfiler] Direct save event failed: ${err.message}`);
  }
}
/**
 * Generates an LLM response for the given conversation context.
 * Utilizes response planning via structured JSON prompts.
 */
async function generateLLMResponse(systemPrompt, context, userMessage, language = 'en', instructionOverride = '', profileText = '', kbContext = '') {
  const plannerPrompt = RESPONSE_PLANNER_PROMPT;
  
  const labels = {
    hi: { caller: 'नागरिक', assistant: 'सहायिका' },
    mr: { caller: 'नागरिक', assistant: 'सहाय्यक' },
    en: { caller: 'Caller', assistant: 'Assistant' }
  };
  const lbl = labels[language] || labels.en;

  let formattedContext = context || '';
  if (language === 'hi' || language === 'mr') {
    formattedContext = formattedContext
      .replace(/User:/g, `${lbl.caller}:`)
      .replace(/Assistant:/g, `${lbl.assistant}:`)
      .replace(/Caller:/g, `${lbl.caller}:`);
  }

  const langInstructions = {
    hi: 'IMPORTANT: Write the "response" field in devanagari script only, entirely in Hindi. Do not use English words.',
    mr: 'IMPORTANT: Write the "response" field in devanagari script only, entirely in Marathi. Do not use English words.',
    en: 'IMPORTANT: Write the "response" field in plain English.',
  };
  const langInstruction = langInstructions[language] || langInstructions.en;

  const fullPrompt = [
    plannerPrompt,
    "",
    `[System Guidelines]: ${systemPrompt}`,
    langInstruction,
    "",
    formattedContext ? `[Conversation History]:\n${formattedContext}` : '',
    profileText ? `[Citizen Profile]: ${profileText}` : '',
    kbContext ? `[Knowledge Grounding Context]: ${kbContext}` : '',
    instructionOverride ? `[State Machine Action Instruction]: ${instructionOverride}` : '',
    "",
    `${lbl.caller}: ${userMessage}`,
    `Generate the JSON response matching the planner schema:`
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
      format: 'json',
      keep_alive: -1,
      options: {
        temperature: 0.3,
        num_predict: 100,
        num_ctx: 768,
        num_thread: 6,
        top_p: 0.95
      },
    },
    {
      timeout: LLM_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/json' },
    }
  );

  const rawText = response.data?.response || '';
  logger.info(`[ResponsePlanner] Raw LLM Planner output: ${rawText.trim()}`);
  
  try {
    const parsed = JSON.parse(rawText);
    if (parsed.response) {
      return parsed.response.trim();
    }
  } catch (err) {
    logger.error(`[ResponsePlanner] Failed to parse planning JSON: ${err.message}`);
  }

  // Fallback to extract text from JSON using regex if JSON parse failed
  const match = rawText.match(/"response"\s*:\s*"([^"]+)"/);
  if (match) {
    return match[1].trim();
  }

  return rawText.trim();
}

// ────────────────────────────────────────────────────────────────────────────────
// POST /session/start
// ────────────────────────────────────────────────────────────────────────────────
router.post('/session/start', async (req, res) => {
  const { sessionId, callerId, channelId } = req.body;

  if (!sessionId || !callerId || !channelId) {
    return res.status(400).json({ error: 'sessionId, callerId, and channelId are required' });
  }

  try {
    metrics.callsTotal++;
    metrics.callsActive++;

    const language = 'en';

    let profile = await CallerProfile.findOne({ callerId });
    if (!profile) {
      profile = new CallerProfile({
        callerId,
        citizenName: callerId === '1001' ? 'Rahul' : null,
        preferredLanguage: 'en'
      });
      await profile.save();
    }

    const session = await sessionManager.createSession(
      sessionId,
      callerId,
      channelId,
      language
    );

    await analyticsAggregator.recordCallStart();

    const greetingText = GREETINGS[language];
    const wavPath = await synthesizeSpeech(greetingText, language, sessionId, 0);

    await sessionManager.addTurn(sessionId, 'assistant', greetingText, 'greeting', 1.0, language);

    logger.info(`[Conversation] Session started: ${sessionId} | caller: ${callerId} | channel: ${channelId}`);

    websocket.broadcastCallUpdate('call_started', {
      sessionId,
      callerId,
      channelId,
      language,
      startTime: session.startTime,
      status: 'active'
    });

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
// ────────────────────────────────────────────────────────────────────────────────
router.post('/conversation/transcript', async (req, res) => {
  const { sessionId, transcript, language: bodyLanguage, isFinal, asrLatencyMs } = req.body;

  if (!sessionId || !transcript) {
    return res.status(400).json({ error: 'sessionId and transcript are required' });
  }

  try {
    const session = await sessionManager.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: `Session not found: ${sessionId}` });
    }

    if (isFinal === false) {
      // Broadcast partial transcript to web dashboard via websocket, but do not trigger AI generation
      websocket.broadcastTranscript(sessionId, {
        role: 'user',
        text: transcript,
        timestamp: new Date(),
        isFinal: false,
        language: bodyLanguage || session.language || 'en'
      });
      return res.json({ action: 'partial_acknowledged', sessionId });
    }
    if (session.status === 'escalated') {
      // Session was previously escalated — don't leave caller in silence
      const transferMessages = {
        en: 'You are being connected to a human agent. Please hold on for a moment.',
        hi: 'आपको एक मानव अधिकारी से जोड़ा जा रहा है। कृपया एक क्षण रुकें।',
        mr: 'आपल्याला एका मानवी अधिकाऱ्याशी जोडले जात आहे. कृपया एक क्षण थांबा.',
      };
      const lang = session.language || 'en';
      const responseText = transferMessages[lang] || transferMessages.en;
      const wavPath = await synthesizeSpeech(responseText, lang, sessionId, session.turns.length + 99);
      if (wavPath) {
        try {
          const backendUrl = process.env.BACKEND_URL || 'http://backend:3000';
          await axios.post(`${backendUrl}/api/call/play`, { channelId: session.channelId, wavPath }, { timeout: 5000 });
        } catch (playErr) { /* non-fatal */ }
      }
      return res.json({ action: 'escalate', reason: 'session_already_escalated', sessionId });
    }
    if (session.status !== 'active') {
      return res.status(409).json({ error: `Session ${sessionId} is not active (status: ${session.status})` });
    }

    if (asrLatencyMs !== undefined) {
      metrics.asrLatencySum += asrLatencyMs / 1000;
      metrics.asrLatencyCount++;
    }

    // 1. Safety Abuse Filter
    const safety = await checkSafety(transcript, session);
    if (!safety.safe) {
      if (safety.action === 'warning') {
        const wavPath = await synthesizeSpeech(safety.responseText, session.language, sessionId, session.turns.length);
        if (wavPath) {
          try {
            const backendUrl = process.env.BACKEND_URL || 'http://backend:3000';
            await axios.post(`${backendUrl}/api/call/play`, { channelId: session.channelId, wavPath }, { timeout: 5000 });
          } catch (playErr) {
            logger.error(`[Conversation] Play warning failed: ${playErr.message}`);
          }
        }
        return res.json({
          action: 'continue',
          responseText: safety.responseText,
          responseWav: wavPath,
          sessionId
        });
      } else if (safety.action === 'escalate') {
        session.escalationReason = safety.reason;
        await generateHandoffBrief(session);
        await escalationManager.triggerEscalation(sessionId, session.channelId, safety.reason);
        return res.json({
          action: 'escalate',
          reason: safety.reason,
          sessionId
        });
      }
    }

    // 2. Emergency Detection System
    const emergency = await checkEmergency(transcript, session);
    if (emergency.isEmergency) {
      logger.info(`[Emergency] Crisis detected! Category: ${emergency.category}`);
      session.escalationReason = `emergency_${emergency.category}`;
      session.status = 'escalated';
      await session.save();

      const backendUrl = process.env.BACKEND_URL || 'http://backend:3000';
      const playText = {
        en: 'Emergency detected. Transferring your call to the emergency response team immediately.',
        hi: 'आपातकालीन स्थिति पाई गई है। आपका कॉल तुरंत आपातकालीन टीम को ट्रांसफर किया जा रहा है।',
        mr: 'आणीबाणीची परिस्थिती आढळली आहे. आपला कॉल त्वरित आपत्कालीन विभागाकडे वर्ग केला जात आहे.'
      };
      
      const responseText = playText[session.language] || playText.en;
      const wavPath = await synthesizeSpeech(responseText, session.language, sessionId, session.turns.length);
      
      if (wavPath) {
        try {
          await axios.post(`${backendUrl}/api/call/play`, { channelId: session.channelId, wavPath }, { timeout: 5000 });
          await new Promise(r => setTimeout(r, 2000));
        } catch (playErr) {
          logger.error(`[Emergency] Play announcement failed: ${playErr.message}`);
        }
      }

      try {
        await axios.post(`${backendUrl}/api/call/transfer`, { channelId: session.channelId, targetExtension: '800' }, { timeout: 5000 });
      } catch (transErr) {
        logger.error(`[Emergency] Call transfer to human queue failed: ${transErr.message}`);
      }

      return res.json({
        action: 'escalate',
        reason: `emergency_${emergency.category}`,
        sessionId
      });
    }

    const profile = await CallerProfile.findOne({ callerId: session.callerId });

    // 3. Language Selection & Code-Switching Detection
    const detectedLang = detectLanguage(transcript);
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

    const contextString = await sessionManager.getContextString(sessionId);

    // 4. Keyword Escalation Check
    const keywordCheck = escalationManager.shouldEscalate(transcript, 'none', 1.0, session);
    if (keywordCheck.escalate) {
      await escalationManager.triggerEscalation(sessionId, session.channelId, keywordCheck.reason);
      return res.json({
        action: 'escalate',
        reason: keywordCheck.reason,
        sessionId,
      });
    }

    // 5. Intent Detection
    const intentResult = await intentDetector.detectIntent(
      transcript,
      contextString,
      language,
      session.profileMetadata ? session.profileMetadata.workflowState : 'greeting'
    );
    const { intent, confidence, subIntent, summary, location, citizenName } = intentResult;

    // 5.1 Fused Confidence Action Check
    if (intentResult.recommended_action === 'Escalate' || intentResult.recommended_action === 'Emergency Transfer') {
      const reason = intentResult.reasoning || 'Fused confidence escalation recommended';
      await escalationManager.triggerEscalation(sessionId, session.channelId, reason);
      return res.json({
        action: 'escalate',
        reason: reason,
        intent,
        sessionId,
      });
    }

    const turnSentiment = await classifySentiment(transcript, language);
    analyticsAggregator.recordIntent(analyticsAggregator.todayKey(), intent).catch(() => {});

    if (confidence < LOW_CONFIDENCE_THRESHOLD) {
      session.consecutiveLowConfidence = (session.consecutiveLowConfidence || 0) + 1;
    } else {
      session.consecutiveLowConfidence = 0;
    }
    await session.save();

    // 6. Confidence Escalation Check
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

    await session.addTurn('user', transcript, intent, confidence, language);

    if (session.turns.length > 0) {
      session.turns[session.turns.length - 1].sentiment = turnSentiment;
      await session.save();
    }

    websocket.broadcastTranscript(sessionId, {
      role: 'user',
      text: transcript,
      timestamp: new Date(),
      intent,
      confidence,
      language,
      sentiment: turnSentiment
    });

    // RAG Knowledge Base lookup from Qdrant - ONLY for information requests!
    let kbContext = '';
    if (intent === 'information_request') {
      try {
        // 1. Query Translation pre-processing for Hindi/Marathi callers
        let englishQuery = transcript;
        if (language === 'hi' || language === 'mr') {
          try {
            const translationPrompt = `Translate the following text to plain English. Output ONLY the English translation and nothing else. No explanation, no quotes.\n\nText: ${transcript}`;
            const transResponse = await axios.post(
              `${OLLAMA_URL}/api/generate`,
              {
                model: MODEL,
                prompt: translationPrompt,
                stream: false,
                keep_alive: -1,
                options: { 
                  temperature: 0.0, 
                  num_predict: 30,
                  num_thread: 6 
                }
              },
              { timeout: 12000 }
            );
            const translatedText = transResponse.data?.response?.trim();
            if (translatedText) {
              englishQuery = translatedText;
              logger.info(`[RAG] Translated query: "${transcript}" -> "${englishQuery}"`);
            }
          } catch (transErr) {
            logger.warn(`[RAG] Query translation failed (non-fatal): ${transErr.message}`);
          }
        }

        // 2. Determine which collections to search
        const collectionsToSearch = ['faq_knowledge', 'government_schemes', 'municipal_services', 'citizen_documents'];

        // 3. Perform parallel searches across selected Qdrant collections
        const searchPromises = collectionsToSearch.map(col => searchKnowledge(col, englishQuery, 1));
        const searchResults = await Promise.all(searchPromises);
        
        // Flatten results and sort by similarity score desc
        const allDocs = searchResults.flat().sort((a, b) => b.score - a.score);

        // 4. Apply similarity thresholds and filter Top-2
        const SIMILARITY_THRESHOLD = 0.70;
        const matchingDocs = allDocs.filter(d => d.score >= SIMILARITY_THRESHOLD).slice(0, 2);

        if (matchingDocs.length > 0) {
          kbContext = "\n[GROUNDED CONTEXT]:\n" + matchingDocs.map(d => {
            const payload = d.payload;
            let info = `- ${payload.content || payload.text || payload.description}`;
            if (payload.scheme_name) {
              info += ` (Scheme: ${payload.scheme_name}, Department: ${payload.department}, Required Documents: ${payload.required_documents.join(', ')})`;
            }
            if (payload.service_name) {
              info += ` (Service: ${payload.service_name}, Department: ${payload.department}, Fee: ${payload.fee}, Processing Time: ${payload.processing_time})`;
            }
            if (payload.document_name) {
              info += ` (Document: ${payload.document_name}, Authority: ${payload.issuing_authority}, Requirements: ${payload.documents_required.join(', ')}, Fee: ${payload.fees})`;
            }
            return info;
          }).join('\n');
          
          logger.info(`[RAG] Injected ${matchingDocs.length} grounded documents from ${collectionsToSearch.length} collections.`);
        } else {
          // Check for low-confidence match (between 0.60 and 0.70)
          const lowConfidenceDocs = allDocs.filter(d => d.score >= 0.60 && d.score < 0.70);
          if (lowConfidenceDocs.length > 0) {
            logger.warn(`[RAG] Low confidence match detected (score: ${lowConfidenceDocs[0].score}). Requesting clarification.`);
            kbContext = `\n[LOW CONFIDENCE KNOWLEDGE MATCHED]: The caller might be asking about "${lowConfidenceDocs[0].payload.scheme_name || lowConfidenceDocs[0].payload.service_name || lowConfidenceDocs[0].payload.document_name || 'verified services'}", but the match is uncertain. Ask a clarifying question to confirm what scheme or service they are referring to.`;
          }
        }
      } catch (ragErr) {
        logger.warn(`[Conversation] RAG retrieval skipped: ${ragErr.message}`);
      }
    }

    // Dialogue State Machine Progression
    const workflowOverride = handleWorkflow(session, {
      intent,
      summary: summary || transcript,
      subIntent,
      location: location || null,
      citizenName: citizenName || null,
      description: transcript
    });

    // Synchronous ticket registration if transitioning to ticket_confirmation state
    if (session.profileMetadata.workflowState === 'ticket_confirmation' && session.complaintStatus !== 'logged') {
      logger.info(`[Conversation] Synchronous grievance extraction triggered for ticket confirmation.`);
      const fullTranscriptForExtraction = session.turns
        .map((t) => `${t.role === 'user' ? 'Caller' : 'AI Agent'}: ${t.text}`)
        .concat([`Caller: ${transcript}`])
        .join('\n');
        
      try {
        const grievance = await grievanceExtractor.extractGrievance(sessionId, fullTranscriptForExtraction);
        if (grievance) {
          const finalPriority = calculatePriority(transcript, grievance.category, turnSentiment);
          
          const DEPARTMENT_ROUTING = {
            road: { name: 'Public Works Department (PWD)', slaHours: 72 },
            water: { name: 'Jal Board / Water Supply Dept', slaHours: 24 },
            electricity: { name: 'Electricity Distribution Board', slaHours: 12 },
            sanitation: { name: 'Municipal Solid Waste Dept', slaHours: 48 },
            healthcare: { name: 'Public Health Department', slaHours: 24 },
            education: { name: 'Municipal Education Board', slaHours: 168 },
            corruption: { name: 'Vigilance Bureau', slaHours: 120 },
            noise: { name: 'Local Police Division', slaHours: 4 },
            other: { name: 'General Grievance Cell', slaHours: 96 }
          };

          const routeInfo = DEPARTMENT_ROUTING[grievance.category] || DEPARTMENT_ROUTING.other;
          grievance.department = routeInfo.name;
          grievance.priority = finalPriority;
          grievance.status = 'open';

          let slaHours = routeInfo.slaHours;
          if (finalPriority === 'urgent') slaHours = Math.max(2, Math.floor(slaHours * 0.25));
          else if (finalPriority === 'high') slaHours = Math.max(4, Math.floor(slaHours * 0.5));
          
          grievance.slaDeadline = new Date(Date.now() + slaHours * 60 * 60 * 1000);
          
          // Duplicate complaint checking (48h window matching category/location)
          const WINDOW_48H = new Date(Date.now() - 48 * 60 * 60 * 1000);
          const duplicate = await Grievance.findOne({
            category: grievance.category,
            location: { $regex: new RegExp(grievance.location, 'i') },
            createdAt: { $gte: WINDOW_48H },
            ticketId: { $ne: grievance.ticketId }
          });

          if (duplicate) {
            grievance.isDuplicate = true;
            grievance.parentTicketId = duplicate.ticketId;
            grievance.department = duplicate.department || 'General Grievance Cell';
            logger.info(`[Grievance] Duplicate matched with parent ticket: ${duplicate.ticketId}`);
          }
          
          // Repeat Caller check
          const pastGrievancesCount = await Grievance.countDocuments({
            callerId: grievance.callerId,
            createdAt: { $lt: grievance.createdAt }
          });
          if (pastGrievancesCount > 0) {
            grievance.isRepeatCaller = true;
          }

          grievance.auditLog.push({
            fromStatus: 'none',
            toStatus: 'open',
            changedBy: 'AI Agent',
            reason: 'Grievance ticket registered synchronously during call flow'
          });

          await grievance.save();
          session.complaintStatus = 'logged';
          session.grievanceId = grievance._id;
          await session.save();

          if (profile) {
            profile.grievanceHistory.push(grievance._id);
            await profile.save();
          }
        }
      } catch (err) {
        logger.error(`[Conversation] Synchronous ticket registration failed: ${err.message}`);
      }
    }

    const updatedContext = await sessionManager.getContextString(sessionId);

    // 7. System Prompt Injection (restructured for prefix caching)
    const systemPrompt = systemPrompts[language] || systemPrompts.en;
    let profileText = '';
    if (profile && profile.citizenName) {
      profileText = `Name is ${profile.citizenName}, preferred language is ${profile.preferredLanguage}.`;
    }
    
    let dynamicHelplineContext = '';
    // Inject ticket details for recitation in confirmation state
    if (session.complaintStatus === 'logged' && session.grievanceId) {
      const gObj = await Grievance.findById(session.grievanceId);
      if (gObj) {
        dynamicHelplineContext += `\n[TICKET CREATED]: Ticket ID is ${gObj.ticketId}. You must read this ticket ID to the caller.`;
      }
    }

    // Inject status check details
    if (session.profileMetadata.workflowState === 'status_check') {
      const latestTicket = await Grievance.findOne({ callerId: session.callerId }).sort({ createdAt: -1 });
      if (latestTicket) {
        dynamicHelplineContext += `\n[TICKET STATUS]: Found ticket ${latestTicket.ticketId} with category ${latestTicket.category}. The current status is "${latestTicket.status}". The assigned department is ${latestTicket.department}. The deadline is ${latestTicket.slaDeadline ? latestTicket.slaDeadline.toLocaleDateString() : 'N/A'}.`;
      } else {
        dynamicHelplineContext += `\n[TICKET STATUS]: No previous tickets found for this caller.`;
      }
    }

    const kbContextCombined = (kbContext || '') + dynamicHelplineContext;

    let responseText;

    // Fast-path: instant canned responses for greetings/farewells
    const FAST_RESPONSES = {
      greeting: {
        en: 'Hello! How can I help you today? Please tell me about your concern.',
        hi: 'नमस्ते! मैं आपकी कैसे मदद कर सकती हूँ? कृपया अपनी समस्या बताएं।',
        mr: 'नमस्कार! मी आपली कशी मदत करू शकते? कृपया तुमची समस्या सांगा.',
      },
      farewell: {
        en: 'Thank you for calling. Have a great day!',
        hi: 'कॉल करने के लिए धन्यवाद। आपका दिन शुभ हो!',
        mr: 'कॉल केल्याबद्दल धन्यवाद. तुमचा दिवस चांगला जाऊ दे!',
      },
    };

    let useFastPath = false;
    if (FAST_RESPONSES[intent]) {
      const userTurns = session.turns.filter(t => t.role === 'user');
      if (intent === 'greeting' && userTurns.length === 0) {
        useFastPath = true;
      } else if (intent === 'farewell' && userTurns.length > 1) {
        useFastPath = true;
      }
    }

    const workflowState = session.profileMetadata ? session.profileMetadata.workflowState : 'greeting';
    let isFastPathTransition = false;
    
    if (workflowState === 'detail_collection') {
      const cleanText = transcript.trim().toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, "").trim();
      if (NEGATIVE_REGEX.test(cleanText)) {
        const templates = {
          en: 'I understand. I am registering your complaint now.',
          hi: 'मैं समझ गई। मैं अभी आपकी शिकायत दर्ज कर रही हूँ।',
          mr: 'मी समजले. मी आता आपली तक्रार नोंदवत आहे।'
        };
        responseText = templates[language] || templates.en;
        isFastPathTransition = true;
        logger.info(`[Conversation] Fastpath detail_collection negative canned response generated: ${responseText}`);
      } else if (AFFIRMATIVE_REGEX.test(cleanText)) {
        const templates = {
          en: 'Please go ahead and describe the details of your complaint.',
          hi: 'कृपया आगे बढ़ें और अपनी शिकायत का विवरण दें।',
          mr: 'कृपया पुढे जा आणि तुमच्या तक्रारीचा तपशील द्या.'
        };
        responseText = templates[language] || templates.en;
        isFastPathTransition = true;
        logger.info(`[Conversation] Fastpath detail_collection affirmative canned response generated: ${responseText}`);
      } else {
        const templates = {
          en: 'I understand. Could you please describe the issue in more detail so I can register it accurately?',
          hi: 'मैं समझ गई। क्या आप कृपया समस्या को और विस्तार से बता सकते हैं ताकि मैं इसे सही तरीके से दर्ज कर सकूँ?',
          mr: 'मला समजले. तुम्ही कृपया समस्या अधिक तपशीलात सांगू शकता का जेणेकरून मी ती अचूकपणे नोंदवू शकेन?'
        };
        responseText = templates[language] || templates.en;
        isFastPathTransition = true;
        logger.info(`[Conversation] Fastpath detail_collection location-received canned response generated: ${responseText}`);
      }
    } else if (workflowState === 'location_collection') {
      // Fast-path: acknowledge issue and ask for location without LLM
      const categoryNames = {
        road: {
          en: 'road-related issue',
          hi: 'सड़क से संबंधित समस्या',
          mr: 'रस्त्यासंबंधीची समस्या'
        },
        water: {
          en: 'water supply issue',
          hi: 'पानी की समस्या',
          mr: 'पाण्याची समस्या'
        },
        electricity: {
          en: 'electricity issue',
          hi: 'बिजली की समस्या',
          mr: 'वीजेची समस्या'
        },
        sanitation: {
          en: 'garbage or sanitation issue',
          hi: 'कचरे या साफ-सफाई की समस्या',
          mr: 'कचरा किंवा स्वच्छतेची समस्या'
        },
        noise: {
          en: 'noise issue',
          hi: 'आवाज या लाउडस्पीकर की समस्या',
          mr: 'आवाजाची समस्या'
        },
        other: {
          en: 'complaint',
          hi: 'शिकायत',
          mr: 'तक्रार'
        }
      };

      const cat = subIntent || intentResult.subIntent || 'other';
      const names = categoryNames[cat] || categoryNames.other;

      const templates = {
        en: `I understand you are reporting a ${names.en}. Could you please tell me the location or area where this is occurring?`,
        hi: `मैं समझ सकती हूँ कि आप ${names.hi} की रिपोर्ट कर रहे हैं। क्या आप मुझे बता सकते हैं कि यह किस स्थान या क्षेत्र में हो रही है?`,
        mr: `मी समजू शकते की तुम्ही ${names.mr} नोंदवत आहात. तुम्ही कृपया मला सांगू शकता का की ही समस्या कोणत्या ठिकाणी किंवा भागात आहे?`
      };
      responseText = templates[language] || templates.en;
      isFastPathTransition = true;
      logger.info(`[Conversation] Fastpath location_collection canned response generated with issue acknowledgement: ${responseText}`);
    } else if (workflowState === 'grievance_collection') {
      // Fast-path: collect more details without LLM
      const templates = {
        en: 'I understand. Could you please describe the issue in more detail so I can register it accurately?',
        hi: 'मैं समझ गई। क्या आप कृपया समस्या को और विस्तार से बता सकते हैं ताकि मैं इसे सही तरीके से दर्ज कर सकूँ?',
        mr: 'मला समजले. तुम्ही कृपया समस्या अधिक तपशीलात सांगू शकता का जेणेकरून मी ती अचूकपणे नोंदवू शकेन?'
      };
      responseText = templates[language] || templates.en;
      isFastPathTransition = true;
      logger.info(`[Conversation] Fastpath grievance_collection canned response generated.`);
    } else if (workflowState === 'followup') {
      const cleanText = transcript.trim().toLowerCase().replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, "").trim();
      if (NEGATIVE_REGEX.test(cleanText)) {
        const templates = {
          en: 'Thank you for calling. Have a great day!',
          hi: 'कॉल करने के लिए धन्यवाद। आपका दिन शुभ हो!',
          mr: 'कॉल केल्याबद्दल धन्यवाद. तुमचा दिवस चांगला जाऊ दे!'
        };
        responseText = templates[language] || templates.en;
        isFastPathTransition = true;
        logger.info(`[Conversation] Fastpath followup negative canned response generated: ${responseText}`);
      } else if (AFFIRMATIVE_REGEX.test(cleanText)) {
        const templates = {
          en: 'What other complaint or query can I help you with today?',
          hi: 'मैं आज आपकी अन्य किस शिकायत या प्रश्न में मदद कर सकती हूँ?',
          mr: 'मी आज तुम्हाला इतर कोणत्या तक्रारीत किंवा प्रश्नात मदत करू शकतो?'
        };
        responseText = templates[language] || templates.en;
        isFastPathTransition = true;
        logger.info(`[Conversation] Fastpath followup affirmative canned response generated: ${responseText}`);
      }
    }

    if (isFastPathTransition) {
      // responseText already set
    } else if (session.profileMetadata.workflowState === 'ticket_confirmation' && session.complaintStatus === 'logged') {
      const gObj = await Grievance.findById(session.grievanceId);
      if (gObj) {
        const ticketId = gObj.ticketId;
        const deptNames = {
          hi: gObj.department === 'Public Works Department (PWD)' ? 'लोक निर्माण विभाग' : gObj.department,
          mr: gObj.department === 'Public Works Department (PWD)' ? 'सार्वजनिक बांधकाम विभाग' : gObj.department,
          en: gObj.department
        };
        const dept = deptNames[language] || gObj.department;
        
        const confirmationTemplates = {
          en: `Your complaint has been successfully registered. Your ticket ID is ${ticketId}. It has been assigned to the ${dept} department and will be resolved soon.`,
          hi: `आपकी शिकायत सफलतापूर्वक दर्ज कर ली गई है। आपका टिकट नंबर ${ticketId} है। इसे ${dept} विभाग को सौंप दिया गया है।`,
          mr: `तुमची तक्रार यशस्वीरित्या नोंदवली गेली आहे. तुमचा तिकीट क्रमांक ${ticketId} आहे. हे ${dept} विभागाकडे सोपवण्यात आले आहे.`
        };
        responseText = confirmationTemplates[language] || confirmationTemplates.en;
        logger.info(`[Conversation] Canned ticket confirmation generated: ${responseText}`);
      }
    } else if (session.profileMetadata.workflowState === 'status_check') {
      const latestTicket = await Grievance.findOne({ callerId: session.callerId }).sort({ createdAt: -1 });
      if (latestTicket) {
        const ticketId = latestTicket.ticketId;
        const status = latestTicket.status;
        const dept = latestTicket.department;
        
        const statusTemplates = {
          en: `Found your latest ticket ${ticketId}. The current status is "${status}". It is assigned to the ${dept} department.`,
          hi: `आपका नवीनतम टिकट ${ticketId} मिला है। इसकी वर्तमान स्थिति "${status}" है। यह ${dept} विभाग को सौंपा गया है।`,
          mr: `तुमचा नवीनतम तिकीट ${ticketId} सापडला आहे. सध्याची स्थिती "${status}" आहे. हे ${dept} विभागाकडे सोपवण्यात आले आहे.`
        };
        responseText = statusTemplates[language] || statusTemplates.en;
        logger.info(`[Conversation] Canned status check generated: ${responseText}`);
      } else {
        const noTicketTemplates = {
          en: "I could not find any previous tickets registered for this number.",
          hi: "मुझे इस नंबर पर दर्ज कोई पिछला टिकट नहीं मिला है।",
          mr: "मला या क्रमांकावर नोंदवलेला कोणताही मागील तिकीट सापडला नाही."
        };
        responseText = noTicketTemplates[language] || noTicketTemplates.en;
      }
    } else if (useFastPath) {
      responseText = FAST_RESPONSES[intent][language] || FAST_RESPONSES[intent].en;
    } else {
      try {
        const contextLines = updatedContext.split('\n');
        const translatedContext = contextLines.map(line => {
          if (line.trim() === '') return line;
          if (language === 'hi') {
            return line.replace(GREETINGS.en, GREETINGS.hi)
                       .replace(FAST_RESPONSES.greeting.en, FAST_RESPONSES.greeting.hi)
                       .replace(FAST_RESPONSES.farewell.en, FAST_RESPONSES.farewell.hi);
          } else if (language === 'mr') {
            return line.replace(GREETINGS.en, GREETINGS.mr)
                       .replace(FAST_RESPONSES.greeting.en, FAST_RESPONSES.greeting.mr)
                       .replace(FAST_RESPONSES.farewell.en, FAST_RESPONSES.farewell.mr);
          }
          return line;
        }).join('\n');

        await recordLatencyEvent(sessionId, session.channelId, 'LLM_START');
        const startLlm = Date.now();
        responseText = await generateLLMResponse(
          systemPrompt,
          translatedContext,
          transcript,
          language,
          workflowOverride,
          profileText,
          kbContextCombined
        );
        const llmTime = Date.now() - startLlm;
        await recordLatencyEvent(sessionId, session.channelId, 'LLM_END', { responseText });
        metrics.llmLatencySum += llmTime / 1000;
        metrics.llmLatencyCount++;

        // Apply hallucination filter (non-blocking — only logs warning)
        if (kbContext) {
          const hallucinationWarning = verifyFactualAccuracy(responseText, systemPrompt + '\n' + kbContextCombined, translatedContext);
          if (hallucinationWarning) {
            logger.warn(`[Conversation] Hallucination warning (response kept): ${hallucinationWarning}`);
          }
        }
      } catch (llmErr) {
        logger.error(`[Conversation] LLM generation failed: ${llmErr.message}`);
        const fallbacks = {
          en: 'I understand your concern. Could you please provide more details so I can help you better?',
          hi: 'मैं आपकी समस्या समझ रही हूँ। क्या आप कृपया थोड़ा और विवरण दे सकती हैं ताकि मैं बेहतर मदद कर सकूँ?',
          mr: 'मला तुमची समस्या समजत आहे. तुम्ही कृपया अधिक तपशील देऊ शकता का जेणेकरून मी अधिक चांगल्या प्रकारे मदत करू शकेन?',
        };
        responseText = fallbacks[language] || fallbacks.en;
      }
    }

    // Guaranteed fallback — if everything above failed, still give a response
    if (!responseText || responseText.trim() === '') {
      const safeDefaults = {
        en: 'Thank you for calling the Government Helpline. How may I assist you today?',
        hi: 'सरकारी हेल्पलाइन में कॉल करने के लिए धन्यवाद। आज मैं आपकी कैसे सहायता कर सकती हूँ?',
        mr: 'सरकारी हेल्पलाइनवर कॉल केल्याबद्दल धन्यवाद. आज मी आपली कशी मदत करू शकते?',
      };
      responseText = safeDefaults[language] || safeDefaults.en;
      logger.warn('[Conversation] Used guaranteed fallback response — all generation paths failed.');
    }

    await session.addTurn(
      'assistant',
      responseText,
      null,
      null,
      language
    );

    websocket.broadcastTranscript(sessionId, {
      role: 'assistant',
      text: responseText,
      timestamp: new Date(),
      intent: intent || 'unclear',
      confidence: confidence || 1.0,
      language,
      sentiment: turnSentiment
    });

    let ttsLanguage = language;
    if (language === 'en') {
      ttsLanguage = 'en';
    } else {
      ttsLanguage = language === 'mr' ? 'mr' : 'hi';
    }

    // Space out ticket ID digits for TTS verbal recitation
    let ttsText = responseText;
    const ticketMatch = responseText.match(/GRV-\d{4}-\d{4}/i);
    if (ticketMatch) {
      const ticketId = ticketMatch[0];
      const spacedTicket = ticketId.toUpperCase().split('').join(' ').replace(/-/g, ' ');
      ttsText = responseText.replace(ticketId, spacedTicket);
      logger.info(`[Conversation] Spaced ticket ID for recitation: ${spacedTicket}`);
    }

    await recordLatencyEvent(sessionId, session.channelId, 'TTS_START');
    const startTts = Date.now();
    const wavPath = await synthesizeSpeech(
      ttsText,
      ttsLanguage,
      sessionId,
      session.turns.length
    );
    const ttsTime = Date.now() - startTts;
    await recordLatencyEvent(sessionId, session.channelId, 'TTS_END', { wavPath });
    metrics.ttsLatencySum += ttsTime / 1000;
    metrics.ttsLatencyCount++;

    if (session.qualityMetrics) {
      session.qualityMetrics.latencyBreakdown.avgSttMs = Math.round((metrics.asrLatencySum / Math.max(metrics.asrLatencyCount, 1)) * 1000);
      session.qualityMetrics.latencyBreakdown.avgLlmMs = Math.round((metrics.llmLatencySum / Math.max(metrics.llmLatencyCount, 1)) * 1000);
      session.qualityMetrics.latencyBreakdown.avgTtsMs = Math.round((metrics.ttsLatencySum / Math.max(metrics.ttsLatencyCount, 1)) * 1000);
      session.sentiment = turnSentiment;
      await session.save();
    }

    if (wavPath) {
      try {
        const backendUrl = process.env.BACKEND_URL || 'http://backend:3000';
        await axios.post(
          `${backendUrl}/api/call/play`,
          { channelId: session.channelId, wavPath },
          { timeout: 5000 }
        );
        logger.info(`[Conversation] Play request sent for channel ${session.channelId} | WAV: ${wavPath}`);
      } catch (playErr) {
        logger.error(`[Conversation] Failed to send play request: ${playErr.message}`);
      }
    } else {
      // TTS synthesis failed — play a pre-cached static fallback so caller doesn't hear silence
      logger.warn(`[Conversation] wavPath is null — attempting cached fallback TTS for language '${ttsLanguage}'.`);
      try {
        const cacheKey = `fallback_${ttsLanguage}`;
        const cachedFallbackPath = `/data/responses/cache/${cacheKey}.wav`;
        const backendUrl = process.env.BACKEND_URL || 'http://backend:3000';
        await axios.post(
          `${backendUrl}/api/call/play`,
          { channelId: session.channelId, wavPath: cachedFallbackPath },
          { timeout: 5000 }
        );
        logger.info(`[Conversation] Fallback static WAV played for channel ${session.channelId}`);
      } catch (fallbackErr) {
        logger.error(`[Conversation] Fallback static WAV play also failed: ${fallbackErr.message}`);
      }
    }

    // Async grievance extraction fallback (if not logged synchronously)
    if (
      (intent === 'complaint' || subIntent) &&
      confidence > 0.7 &&
      session.complaintStatus === 'none'
    ) {
      const fullTranscript = session.turns
        .map((t) => `${t.role === 'user' ? 'Caller' : 'AI Agent'}: ${t.text}`)
        .join('\n');

      await sessionManager.getSession(sessionId).then(async (s) => {
        if (s && s.complaintStatus === 'none') {
          s.complaintStatus = 'captured';
          await s.save();
        }
      });

      grievanceExtractor.extractGrievance(sessionId, fullTranscript)
        .then(async (grievance) => {
          if (grievance) {
            try {
              if (profile) {
                profile.grievanceHistory.push(grievance._id);
                await profile.save();
              }

              const finalPriority = calculatePriority(transcript, grievance.category, turnSentiment);
              grievance.priority = finalPriority;
              grievance.status = 'open';

              const DEPARTMENT_ROUTING = {
                road: { name: 'Public Works Department (PWD)', slaHours: 72 },
                water: { name: 'Jal Board / Water Supply Dept', slaHours: 24 },
                electricity: { name: 'Electricity Distribution Board', slaHours: 12 },
                sanitation: { name: 'Municipal Solid Waste Dept', slaHours: 48 },
                healthcare: { name: 'Public Health Department', slaHours: 24 },
                education: { name: 'Municipal Education Board', slaHours: 168 },
                corruption: { name: 'Vigilance Bureau', slaHours: 120 },
                noise: { name: 'Local Police Division', slaHours: 4 },
                other: { name: 'General Grievance Cell', slaHours: 96 }
              };

              const routeInfo = DEPARTMENT_ROUTING[grievance.category] || DEPARTMENT_ROUTING.other;
              grievance.department = routeInfo.name;
              
              let slaHours = routeInfo.slaHours;
              if (finalPriority === 'urgent') slaHours = Math.max(2, Math.floor(slaHours * 0.25));
              else if (finalPriority === 'high') slaHours = Math.max(4, Math.floor(slaHours * 0.5));
              
              grievance.slaDeadline = new Date(Date.now() + slaHours * 60 * 60 * 1000);
              
              const WINDOW_48H = new Date(Date.now() - 48 * 60 * 60 * 1000);
              const duplicate = await Grievance.findOne({
                category: grievance.category,
                location: { $regex: new RegExp(grievance.location, 'i') },
                createdAt: { $gte: WINDOW_48H },
                ticketId: { $ne: grievance.ticketId }
              });

              if (duplicate) {
                grievance.isDuplicate = true;
                grievance.parentTicketId = duplicate.ticketId;
                grievance.department = duplicate.department || 'General Grievance Cell';
              }
              
              const pastGrievancesCount = await Grievance.countDocuments({
                callerId: grievance.callerId,
                createdAt: { $lt: grievance.createdAt }
              });
              if (pastGrievancesCount > 0) {
                grievance.isRepeatCaller = true;
              }

              grievance.auditLog.push({
                fromStatus: 'none',
                toStatus: 'open',
                changedBy: 'AI Agent',
                reason: 'Grievance ticket registered during call'
              });
              await grievance.save();
              logger.info(`[Grievance] Async ticket registered: ${grievance.ticketId}`);
            } catch (saveErr) {
              logger.error(`[Conversation] Grievance save failed: ${saveErr.message}`);
            }
          }
        })
        .catch((err) => logger.error(`[Conversation] Grievance extraction error: ${err.message}`));
    }

    logger.info(
      `[Conversation] Transcript processed | session: ${sessionId} | intent: ${intent} | lang: ${language}`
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
// ────────────────────────────────────────────────────────────────────────────────
router.post('/session/end', async (req, res) => {
  const { sessionId } = req.body;

  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required' });
  }

  try {
    if (metrics.callsActive > 0) {
      metrics.callsActive--;
    }

    const session = await sessionManager.getSession(sessionId);
    if (!session) {
      return res.status(404).json({ error: `Session not found: ${sessionId}` });
    }

    const closedSession = await sessionManager.closeSession(sessionId, {
      status: session.status === 'escalated' ? 'escalated' : 'completed',
    });

    analyticsAggregator.recordCallEnd(closedSession).catch(() => {});

    callSummarizer.summarizeCall(sessionId).catch((err) =>
      logger.error(`[Conversation] Summarization error for ${sessionId}: ${err.message}`)
    );

    if (closedSession.complaintStatus === 'none') {
      const fullTranscript = closedSession.turns
        .map((t) => `${t.role === 'user' ? 'Caller' : 'AI Agent'}: ${t.text}`)
        .join('\n');
      
      const profile = await CallerProfile.findOne({ callerId: closedSession.callerId });

      grievanceExtractor.extractGrievance(sessionId, fullTranscript)
        .then(async (grievance) => {
          if (grievance) {
            try {
              if (profile) {
                profile.grievanceHistory.push(grievance._id);
                await profile.save();
              }
              const finalPriority = calculatePriority(fullTranscript, grievance.category, 'Neutral');
              grievance.priority = finalPriority;
              grievance.status = 'open';
              
              const DEPARTMENT_ROUTING = {
                road: { name: 'Public Works Department (PWD)', slaHours: 72 },
                water: { name: 'Jal Board / Water Supply Dept', slaHours: 24 },
                electricity: { name: 'Electricity Distribution Board', slaHours: 12 },
                sanitation: { name: 'Municipal Solid Waste Dept', slaHours: 48 },
                healthcare: { name: 'Public Health Department', slaHours: 24 },
                education: { name: 'Municipal Education Board', slaHours: 168 },
                corruption: { name: 'Vigilance Bureau', slaHours: 120 },
                noise: { name: 'Local Police Division', slaHours: 4 },
                other: { name: 'General Grievance Cell', slaHours: 96 }
              };

              const routeInfo = DEPARTMENT_ROUTING[grievance.category] || DEPARTMENT_ROUTING.other;
              grievance.department = routeInfo.name;

              let slaHours = routeInfo.slaHours;
              if (finalPriority === 'urgent') slaHours = Math.max(2, Math.floor(slaHours * 0.25));
              else if (finalPriority === 'high') slaHours = Math.max(4, Math.floor(slaHours * 0.5));
              
              grievance.slaDeadline = new Date(Date.now() + slaHours * 60 * 60 * 1000);

              const WINDOW_48H = new Date(Date.now() - 48 * 60 * 60 * 1000);
              const duplicate = await Grievance.findOne({
                category: grievance.category,
                location: { $regex: new RegExp(grievance.location, 'i') },
                createdAt: { $gte: WINDOW_48H },
                ticketId: { $ne: grievance.ticketId }
              });

              if (duplicate) {
                grievance.isDuplicate = true;
                grievance.parentTicketId = duplicate.ticketId;
                grievance.department = duplicate.department || 'General Grievance Cell';
              }

              const pastGrievancesCount = await Grievance.countDocuments({
                callerId: grievance.callerId,
                createdAt: { $lt: grievance.createdAt }
              });
              if (pastGrievancesCount > 0) {
                grievance.isRepeatCaller = true;
              }

              grievance.auditLog.push({
                fromStatus: 'none',
                toStatus: 'open',
                changedBy: 'AI Agent',
                reason: 'Grievance ticket registered at call end'
              });
              await grievance.save();
            } catch (err) {
              logger.error(`[Conversation] End session grievance save error: ${err.message}`);
            }
          }
        })
        .catch((err) =>
          logger.error(`[Conversation] Final grievance extraction error: ${err.message}`)
        );
    }

    logger.info(`[Conversation] Session ended: ${sessionId} | duration: ${closedSession.duration}s`);

    websocket.broadcastCallUpdate('call_ended', {
      sessionId,
      duration: closedSession.duration,
      status: closedSession.status
    });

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
// Prometheus Metrics Scraper Endpoint
// ────────────────────────────────────────────────────────────────────────────────
router.get('/metrics', (req, res) => {
  res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  const asrAvg = metrics.asrLatencyCount > 0 ? (metrics.asrLatencySum / metrics.asrLatencyCount).toFixed(3) : 0;
  const llmAvg = metrics.llmLatencyCount > 0 ? (metrics.llmLatencySum / metrics.llmLatencyCount).toFixed(3) : 0;
  const ttsAvg = metrics.ttsLatencyCount > 0 ? (metrics.ttsLatencySum / metrics.ttsLatencyCount).toFixed(3) : 0;

  res.send(`
# HELP call_center_calls_total Total calls processed
# TYPE call_center_calls_total counter
call_center_calls_total ${metrics.callsTotal}

# HELP call_center_calls_active Active concurrent calls
# TYPE call_center_calls_active gauge
call_center_calls_active ${metrics.callsActive}

# HELP call_center_asr_latency_avg_seconds Average Automatic Speech Recognition latency
# TYPE call_center_asr_latency_avg_seconds gauge
call_center_asr_latency_avg_seconds ${asrAvg}

# HELP call_center_llm_latency_avg_seconds Average LLM generation latency
# TYPE call_center_llm_latency_avg_seconds gauge
call_center_llm_latency_avg_seconds ${llmAvg}

# HELP call_center_tts_latency_avg_seconds Average Text-To-Speech synthesis latency
# TYPE call_center_tts_latency_avg_seconds gauge
call_center_tts_latency_avg_seconds ${ttsAvg}
`.trim() + '\n');
});

// ────────────────────────────────────────────────────────────────────────────────
// Phase 4: Grievance / Ticket Workflow Board APIs
// ────────────────────────────────────────────────────────────────────────────────
router.get('/api/tickets', async (req, res) => {
  try {
    const list = await Grievance.find({}).sort({ createdAt: -1 });
    return res.json(list);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/api/tickets/:id/transition', async (req, res) => {
  const { id } = req.params;
  const { toStatus, changedBy, reason } = req.body;
  const VALID_STATUSES = ['open', 'assigned', 'in_progress', 'resolved', 'closed'];

  if (!VALID_STATUSES.includes(toStatus)) {
    return res.status(400).json({ error: 'Invalid target status' });
  }

  try {
    const grievance = await Grievance.findById(id);
    if (!grievance) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    const fromStatus = grievance.status;
    grievance.status = toStatus;
    
    if (toStatus === 'resolved') {
      grievance.resolvedAt = new Date();
    }
    
    grievance.auditLog.push({
      fromStatus,
      toStatus,
      changedBy: changedBy || 'Supervisor',
      reason: reason || 'Status transition request'
    });
    
    await grievance.save();
    logger.info(`[Grievance] Ticket ${grievance.ticketId} transitioned from '${fromStatus}' to '${toStatus}'`);
    return res.json(grievance);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// Phase 13: Human Agent Assist Handoff API
// ────────────────────────────────────────────────────────────────────────────────
router.get('/api/handoff/:channelId', async (req, res) => {
  const { channelId } = req.params;
  try {
    const session = await Session.findOne({ channelId }).sort({ startTime: -1 });
    if (!session) {
      const sessionBySess = await sessionManager.getSession(channelId);
      if (sessionBySess && sessionBySess.profileMetadata?.handoffBrief) {
        return res.json(sessionBySess.profileMetadata.handoffBrief);
      }
      return res.status(404).json({ error: 'Session not found for channel' });
    }
    const brief = session.profileMetadata?.handoffBrief || {};
    return res.json(brief);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /session/:sessionId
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

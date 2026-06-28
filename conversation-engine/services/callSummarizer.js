'use strict';

/**
 * services/callSummarizer.js
 * Generates a 2-3 sentence summary of a completed call session using Ollama LLM.
 * Also extracts sentiment and resolution status from the conversation.
 * Updates the session document with summary and sentiment in MongoDB.
 *
 * Shared constants:
 *   - Ollama URL: http://llm:11434
 *   - Model:      qwen2.5:3b
 */

const axios = require('axios');
const Session = require('../models/Session');
const logger = require('../utils/logger');

const OLLAMA_URL = 'http://llm:11434';
const MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:0.5b';
const SUMMARIZE_TIMEOUT_MS = 60000;

/**
 * Builds the summarization prompt from a session's turn history.
 *
 * @param {string} fullTranscript - Formatted conversation text
 * @param {string} language       - Session language
 * @returns {string}
 */
function buildSummarizationPrompt(fullTranscript, language) {
  return `You are a call center analytics system. Analyze the following government helpline call transcript and return ONLY a valid JSON object. Do NOT add any explanation or markdown.

Transcript:
"""
${fullTranscript}
"""

Return this exact JSON structure:
{
  "summary": "<2-3 sentence English summary of what happened in the call>",
  "sentiment": "<one of: positive, neutral, negative — based on caller's overall tone>",
  "resolution": "<one of: resolved, unresolved, escalated, partial — was the issue addressed?>",
  "language": "<detected primary language of call: en, hi, or mr>"
}

Rules:
- summary MUST be in English regardless of call language.
- sentiment: positive = caller satisfied, negative = caller frustrated/angry, neutral = matter-of-fact.
- resolution: resolved = issue was fully addressed, unresolved = no resolution, escalated = transferred to human, partial = partially addressed.
- Return ONLY valid JSON. No additional text.`;
}

/**
 * Summarizes a completed call session.
 * Fetches the session from MongoDB, builds the transcript, queries Ollama,
 * and updates the session with summary + sentiment.
 *
 * @param {string} sessionId
 * @returns {Promise<{summary: string, sentiment: string, resolution: string, language: string}|null>}
 */
async function summarizeCall(sessionId) {
  try {
    const session = await Session.findOne({ sessionId });
    if (!session) {
      logger.warn(`[CallSummarizer] Session not found: ${sessionId}`);
      return null;
    }

    if (!session.turns || session.turns.length === 0) {
      logger.warn(`[CallSummarizer] No turns to summarize for session: ${sessionId}`);
      return null;
    }

    // Build full transcript text
    const fullTranscript = session.turns
      .map((t) => `${t.role === 'user' ? 'Caller' : 'AI Agent'}: ${t.text}`)
      .join('\n');

    const prompt = buildSummarizationPrompt(fullTranscript, session.language);

    const response = await axios.post(
      `${OLLAMA_URL}/api/generate`,
      {
        model: MODEL,
        prompt,
        stream: false,
        format: 'json',
        keep_alive: -1,
        options: {
          temperature: 0.2,
          num_predict: 200,
        },
      },
      {
        timeout: SUMMARIZE_TIMEOUT_MS,
        headers: { 'Content-Type': 'application/json' },
      }
    );

    const rawText =
      response.data?.response || response.data?.message?.content || '';

    let parsed;
    try {
      parsed = JSON.parse(rawText.trim());
    } catch {
      const match = rawText.match(/\{[\s\S]*\}/);
      if (match) {
        parsed = JSON.parse(match[0]);
      } else {
        throw new Error('No JSON in summarization response');
      }
    }

    const validSentiments = ['positive', 'neutral', 'negative'];
    const sentiment = validSentiments.includes(parsed?.sentiment)
      ? parsed.sentiment
      : 'neutral';

    const result = {
      summary: parsed?.summary || 'Call completed.',
      sentiment,
      resolution: parsed?.resolution || 'unresolved',
      language: parsed?.language || session.language,
    };

    // Persist to session
    await Session.findOneAndUpdate(
      { sessionId },
      {
        $set: {
          summary: result.summary,
          sentiment: result.sentiment,
        },
      }
    );

    logger.info(
      `[CallSummarizer] Summary generated for session ${sessionId} | sentiment: ${result.sentiment} | resolution: ${result.resolution}`
    );

    return result;
  } catch (err) {
    logger.error(`[CallSummarizer] Error for session ${sessionId}: ${err.message}`);
    return null;
  }
}

module.exports = { summarizeCall };

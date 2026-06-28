'use strict';

/**
 * models/Session.js
 * Mongoose schema for call sessions.
 * Each session tracks the full conversation lifecycle including turns,
 * language, intent confidence, escalation state, and grievance linkage.
 */

const mongoose = require('mongoose');
const { Schema } = mongoose;

// ── Turn sub-document ────────────────────────────────────────────────────────
const TurnSchema = new Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    text: {
      type: String,
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    intent: {
      type: String,
      default: null,
    },
    confidence: {
      type: Number,
      default: null,
    },
    language: {
      type: String,
      default: null,
    },
    sentiment: {
      type: String,
      enum: ['Angry', 'Frustrated', 'Neutral', 'Happy', 'Urgent', null],
      default: null,
    },
    wordTimestamps: [
      {
        word: String,
        start: Number,
        end: Number,
        confidence: Number,
      },
    ],
  },
  { _id: false }
);

// ── Session schema ────────────────────────────────────────────────────────────
const SessionSchema = new Schema(
  {
    sessionId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    callerId: {
      type: String,
      required: true,
    },
    channelId: {
      type: String,
      required: true,
    },
    language: {
      type: String,
      enum: ['en', 'hi', 'mr'],
      default: 'en',
    },
    status: {
      type: String,
      enum: ['active', 'completed', 'escalated', 'failed'],
      default: 'active',
    },
    turns: {
      type: [TurnSchema],
      default: [],
    },
    /** Last N turns formatted as text for LLM context injection */
    context: {
      type: String,
      default: '',
    },
    complaintStatus: {
      type: String,
      enum: ['none', 'captured', 'logged'],
      default: 'none',
    },
    escalationReason: {
      type: String,
      default: null,
    },
    /** Counter for consecutive low-confidence LLM responses */
    consecutiveLowConfidence: {
      type: Number,
      default: 0,
    },
    startTime: {
      type: Date,
      default: Date.now,
    },
    endTime: {
      type: Date,
      default: null,
    },
    /** Call duration in seconds, computed on session close */
    duration: {
      type: Number,
      default: 0,
    },
    summary: {
      type: String,
      default: null,
    },
    sentiment: {
      type: String,
      enum: ['positive', 'neutral', 'negative', 'Angry', 'Frustrated', 'Happy', 'Urgent', 'Neutral', null],
      default: null,
    },
    grievanceId: {
      type: Schema.Types.ObjectId,
      ref: 'Grievance',
      default: null,
    },
    profileMetadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
    qualityMetrics: {
      interruptionCount: { type: Number, default: 0 },
      totalSilenceDurationSec: { type: Number, default: 0 },
      talkListenRatio: { type: Number, default: 0.5 },
      avgSttConfidence: { type: Number, default: 0 },
      latencyBreakdown: {
        avgSttMs: { type: Number, default: 0 },
        avgLlmMs: { type: Number, default: 0 },
        avgTtsMs: { type: Number, default: 0 }
      }
    },
  },
  {
    timestamps: false,
    collection: 'sessions',
  }
);

// ── Static methods ────────────────────────────────────────────────────────────

/**
 * Returns all currently active sessions.
 * @returns {Promise<Session[]>}
 */
SessionSchema.statics.getActiveSessions = function () {
  return this.find({ status: 'active' }).sort({ startTime: -1 });
};

// ── Instance methods ──────────────────────────────────────────────────────────

/**
 * Appends a new turn to the session and refreshes the context string.
 * Context keeps only the last 10 turns (MAX_CONTEXT_TURNS).
 *
 * @param {string} role        - 'user' | 'assistant'
 * @param {string} text        - Turn text
 * @param {string} [intent]    - Detected intent (for user turns)
 * @param {number} [confidence]- Intent confidence score
 * @param {string} [language]  - Language of this turn
 * @returns {Promise<Session>}
 */SessionSchema.methods.addTurn = async function (
  role,
  text,
  intent = null,
  confidence = null,
  language = null
) {
  this.turns.push({
    role,
    text,
    timestamp: new Date(),
    intent,
    confidence,
    language: language || this.language,
  });

  // 1. Layer 1: Immediate Memory (last 2 turns)
  const recentTurns = this.turns.slice(-2);
  const immediateMemory = recentTurns
    .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`)
    .join('\n');

  // 2. Layer 2: Working Memory (Slots, Workflow State, Intent)
  const meta = this.profileMetadata || {};
  const slots = meta.extractedSlots || {};
  const workingMemory = [
    `- Intent: ${intent || this.turns[this.turns.length - 1].intent || 'complaint'}`,
    `- Slots: Name=${slots.citizenName || 'null'}, Location=${slots.location || 'null'}, Category=${slots.category || 'null'}, Department=${slots.department || 'null'}`,
    `- State: ${meta.workflowState || 'greeting'}`
  ].join('\n');

  // 3. Layer 3: Long-Term Summary (Summary of earlier conversation)
  let longTermSummary = '';
  if (this.turns.length > 4) {
    const oldTurns = this.turns.slice(0, -2);
    let summaryParts = [];
    if (slots.citizenName) summaryParts.push(`Name confirmed as ${slots.citizenName}`);
    if (slots.location) summaryParts.push(`Location specified near ${slots.location}`);
    if (slots.category) summaryParts.push(`Complaint registered under ${slots.category}`);
    if (slots.description && slots.description !== 'yes' && slots.description !== 'no') {
      summaryParts.push(`Details described: "${slots.description}"`);
    }
    
    longTermSummary = summaryParts.length > 0 
      ? summaryParts.join('. ') + '.'
      : 'Grievance helpline session initialized.';
  } else {
    longTermSummary = 'Helpline assistant greeted the caller.';
  }

  // Combine into unified 3-layer sliding context
  this.context = [
    `[Layer 1: Immediate Memory]`,
    immediateMemory,
    `\n[Layer 2: Working Memory]`,
    workingMemory,
    `\n[Layer 3: Long-Term Summary]`,
    longTermSummary
  ].join('\n');

  return this.save();
};

module.exports = mongoose.model('Session', SessionSchema);

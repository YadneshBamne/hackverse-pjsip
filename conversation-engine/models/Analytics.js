'use strict';

/**
 * models/Analytics.js
 * Mongoose schema for daily aggregated call analytics.
 * One document per day (keyed by YYYY-MM-DD date string).
 * Tracks call volumes, durations, language breakdown, intent/category
 * distributions, sentiment counts, and escalation rates.
 */

const mongoose = require('mongoose');
const { Schema } = mongoose;

const AnalyticsSchema = new Schema(
  {
    /** Date in YYYY-MM-DD format — primary key */
    date: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },

    // ── Call volume counters ─────────────────────────────────────────────────
    totalCalls: { type: Number, default: 0 },
    completedCalls: { type: Number, default: 0 },
    escalatedCalls: { type: Number, default: 0 },
    failedCalls: { type: Number, default: 0 },

    // ── Duration metrics ─────────────────────────────────────────────────────
    avgDurationSec: { type: Number, default: 0 },
    totalDurationSec: { type: Number, default: 0 },

    // ── Language breakdown ───────────────────────────────────────────────────
    byLanguage: {
      en: { type: Number, default: 0 },
      hi: { type: Number, default: 0 },
      mr: { type: Number, default: 0 },
    },

    // ── Intent distribution — dynamic keys (intent → count) ─────────────────
    byIntent: {
      type: Map,
      of: Number,
      default: {},
    },

    // ── Grievance category distribution — dynamic keys ───────────────────────
    byCategory: {
      type: Map,
      of: Number,
      default: {},
    },

    // ── Sentiment breakdown ──────────────────────────────────────────────────
    sentimentCounts: {
      positive: { type: Number, default: 0 },
      neutral: { type: Number, default: 0 },
      negative: { type: Number, default: 0 },
    },

    // ── Derived rate metrics (computed on update) ────────────────────────────
    /** Escalation rate as a percentage (0–100) */
    escalationRate: { type: Number, default: 0 },

    /** Answer/connection rate as a percentage */
    answerRate: { type: Number, default: 0 },

    updatedAt: { type: Date, default: Date.now },
  },
  {
    collection: 'analytics_daily',
  }
);

module.exports = mongoose.model('Analytics', AnalyticsSchema);

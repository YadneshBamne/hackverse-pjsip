'use strict';

/**
 * services/analyticsAggregator.js
 * Daily analytics aggregation service.
 * Provides upsert-based counters for call volumes, durations, languages,
 * intents, grievance categories, and sentiment — keyed by YYYY-MM-DD date.
 */

const Analytics = require('../models/Analytics');
const logger = require('../utils/logger');

/**
 * Returns today's date in YYYY-MM-DD format.
 * @returns {string}
 */
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Records the start of a new call — increments totalCalls for the day.
 *
 * @param {string} [date] - YYYY-MM-DD (defaults to today)
 * @returns {Promise<Analytics>}
 */
async function recordCallStart(date = todayKey()) {
  try {
    return await Analytics.findOneAndUpdate(
      { date },
      {
        $inc: { totalCalls: 1 },
        $set: { updatedAt: new Date() },
      },
      { upsert: true, new: true }
    );
  } catch (err) {
    logger.error(`[Analytics] recordCallStart error: ${err.message}`);
  }
}

/**
 * Records the end of a call — updates duration, language, sentiment, and escalation counters.
 * Recalculates avgDurationSec and escalationRate.
 *
 * @param {object} session - Mongoose Session document (must have duration, language, sentiment, status)
 * @param {string} [date]  - YYYY-MM-DD (defaults to today)
 * @returns {Promise<Analytics>}
 */
async function recordCallEnd(session, date = todayKey()) {
  if (!session) return;

  try {
    const incFields = {};

    // Status-based counters
    if (session.status === 'completed') incFields.completedCalls = 1;
    else if (session.status === 'escalated') incFields.escalatedCalls = 1;
    else if (session.status === 'failed') incFields.failedCalls = 1;

    // Language counter
    const lang = session.language || 'en';
    if (['en', 'hi', 'mr'].includes(lang)) {
      incFields[`byLanguage.${lang}`] = 1;
    }

    // Sentiment counter
    const sentiment = session.sentiment;
    if (['positive', 'neutral', 'negative'].includes(sentiment)) {
      incFields[`sentimentCounts.${sentiment}`] = 1;
    }

    // Duration
    const durationSec = session.duration || 0;
    incFields.totalDurationSec = durationSec;

    // Perform upsert with increments
    const doc = await Analytics.findOneAndUpdate(
      { date },
      {
        $inc: incFields,
        $set: { updatedAt: new Date() },
      },
      { upsert: true, new: true }
    );

    // Recalculate derived metrics
    const finishedCalls = doc.completedCalls + doc.escalatedCalls + doc.failedCalls;
    const avgDuration =
      finishedCalls > 0 ? Math.round(doc.totalDurationSec / finishedCalls) : 0;
    const escalationRate =
      doc.totalCalls > 0
        ? parseFloat(((doc.escalatedCalls / doc.totalCalls) * 100).toFixed(2))
        : 0;

    await Analytics.findOneAndUpdate(
      { date },
      { $set: { avgDurationSec: avgDuration, escalationRate } }
    );

    logger.debug(
      `[Analytics] recordCallEnd date=${date} lang=${lang} status=${session.status} dur=${durationSec}s`
    );

    return doc;
  } catch (err) {
    logger.error(`[Analytics] recordCallEnd error: ${err.message}`);
  }
}

/**
 * Increments the intent counter for a given date.
 *
 * @param {string} date   - YYYY-MM-DD
 * @param {string} intent - Intent string (e.g. 'complaint')
 * @returns {Promise<void>}
 */
async function recordIntent(date = todayKey(), intent) {
  if (!intent) return;
  try {
    await Analytics.findOneAndUpdate(
      { date },
      {
        $inc: { [`byIntent.${intent}`]: 1 },
        $set: { updatedAt: new Date() },
      },
      { upsert: true }
    );
  } catch (err) {
    logger.error(`[Analytics] recordIntent error: ${err.message}`);
  }
}

/**
 * Increments the grievance category counter for a given date.
 *
 * @param {string} date     - YYYY-MM-DD
 * @param {string} category - Category string (e.g. 'road')
 * @returns {Promise<void>}
 */
async function recordCategory(date = todayKey(), category) {
  if (!category) return;
  try {
    await Analytics.findOneAndUpdate(
      { date },
      {
        $inc: { [`byCategory.${category}`]: 1 },
        $set: { updatedAt: new Date() },
      },
      { upsert: true }
    );
  } catch (err) {
    logger.error(`[Analytics] recordCategory error: ${err.message}`);
  }
}

/**
 * Returns the Analytics document for a specific date.
 *
 * @param {string} [date] - YYYY-MM-DD (defaults to today)
 * @returns {Promise<Analytics|null>}
 */
async function getDailyAnalytics(date = todayKey()) {
  try {
    return await Analytics.findOne({ date });
  } catch (err) {
    logger.error(`[Analytics] getDailyAnalytics error: ${err.message}`);
    return null;
  }
}

/**
 * Returns Analytics documents for a date range (inclusive).
 *
 * @param {string} fromDate - YYYY-MM-DD
 * @param {string} toDate   - YYYY-MM-DD
 * @returns {Promise<Analytics[]>}
 */
async function getRangeAnalytics(fromDate, toDate) {
  try {
    return await Analytics.find({
      date: { $gte: fromDate, $lte: toDate },
    }).sort({ date: 1 });
  } catch (err) {
    logger.error(`[Analytics] getRangeAnalytics error: ${err.message}`);
    return [];
  }
}

module.exports = {
  recordCallStart,
  recordCallEnd,
  recordIntent,
  recordCategory,
  getDailyAnalytics,
  getRangeAnalytics,
  todayKey,
};

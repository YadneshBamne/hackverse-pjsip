'use strict';

/**
 * routes/analytics.js
 * REST API for call analytics data retrieval.
 * Mounted at /analytics in server.js.
 *
 * Endpoints:
 *   GET /daily                      — Today's analytics
 *   GET /range?from=YYYY-MM-DD&to=  — Date range analytics
 *   GET /categories                 — Grievance category breakdown
 *   GET /languages                  — Language distribution
 *   GET /escalations                — Escalation rate trends
 *   GET /sentiment                  — Sentiment distribution
 */

const express = require('express');
const router = express.Router();
const Analytics = require('../models/Analytics');
const Grievance = require('../models/Grievance');
const {
  getDailyAnalytics,
  getRangeAnalytics,
  todayKey,
} = require('../services/analyticsAggregator');
const logger = require('../utils/logger');

// ────────────────────────────────────────────────────────────────────────────────
// GET /analytics/daily
// Returns today's analytics document.
// ────────────────────────────────────────────────────────────────────────────────
router.get('/daily', async (req, res) => {
  try {
    const date = req.query.date || todayKey();
    const analytics = await getDailyAnalytics(date);

    if (!analytics) {
      return res.json({
        date,
        message: 'No data for this date',
        totalCalls: 0,
        completedCalls: 0,
        escalatedCalls: 0,
        failedCalls: 0,
        avgDurationSec: 0,
        byLanguage: { en: 0, hi: 0, mr: 0 },
        sentimentCounts: { positive: 0, neutral: 0, negative: 0 },
        escalationRate: 0,
      });
    }

    return res.json(analytics);
  } catch (err) {
    logger.error(`[AnalyticsRoute] GET /daily error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to get daily analytics' });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /analytics/range?from=YYYY-MM-DD&to=YYYY-MM-DD
// Returns analytics for a date range. Aggregates totals across days.
// ────────────────────────────────────────────────────────────────────────────────
router.get('/range', async (req, res) => {
  const { from, to } = req.query;

  if (!from || !to) {
    return res.status(400).json({ error: 'from and to query parameters are required (YYYY-MM-DD)' });
  }

  if (from > to) {
    return res.status(400).json({ error: 'from date must be before or equal to to date' });
  }

  try {
    const docs = await getRangeAnalytics(from, to);

    // Aggregate totals
    const totals = docs.reduce(
      (acc, doc) => {
        acc.totalCalls += doc.totalCalls || 0;
        acc.completedCalls += doc.completedCalls || 0;
        acc.escalatedCalls += doc.escalatedCalls || 0;
        acc.failedCalls += doc.failedCalls || 0;
        acc.totalDurationSec += doc.totalDurationSec || 0;
        acc.byLanguage.en += doc.byLanguage?.en || 0;
        acc.byLanguage.hi += doc.byLanguage?.hi || 0;
        acc.byLanguage.mr += doc.byLanguage?.mr || 0;
        acc.sentimentCounts.positive += doc.sentimentCounts?.positive || 0;
        acc.sentimentCounts.neutral += doc.sentimentCounts?.neutral || 0;
        acc.sentimentCounts.negative += doc.sentimentCounts?.negative || 0;
        return acc;
      },
      {
        totalCalls: 0,
        completedCalls: 0,
        escalatedCalls: 0,
        failedCalls: 0,
        totalDurationSec: 0,
        byLanguage: { en: 0, hi: 0, mr: 0 },
        sentimentCounts: { positive: 0, neutral: 0, negative: 0 },
      }
    );

    const finishedCalls = totals.completedCalls + totals.escalatedCalls + totals.failedCalls;
    totals.avgDurationSec = finishedCalls > 0
      ? Math.round(totals.totalDurationSec / finishedCalls)
      : 0;
    totals.escalationRate = totals.totalCalls > 0
      ? parseFloat(((totals.escalatedCalls / totals.totalCalls) * 100).toFixed(2))
      : 0;

    return res.json({
      from,
      to,
      days: docs.length,
      totals,
      daily: docs,
    });
  } catch (err) {
    logger.error(`[AnalyticsRoute] GET /range error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to get range analytics' });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /analytics/categories
// Returns grievance counts broken down by category from the grievances collection.
// ────────────────────────────────────────────────────────────────────────────────
router.get('/categories', async (req, res) => {
  try {
    const result = await Grievance.aggregate([
      {
        $group: {
          _id: '$category',
          count: { $sum: 1 },
          openCount: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
          resolvedCount: { $sum: { $cond: [{ $eq: ['$status', 'resolved'] }, 1, 0] } },
        },
      },
      { $sort: { count: -1 } },
    ]);

    const categories = result.map(({ _id, count, openCount, resolvedCount }) => ({
      category: _id,
      total: count,
      open: openCount,
      resolved: resolvedCount,
      resolutionRate: count > 0 ? parseFloat(((resolvedCount / count) * 100).toFixed(1)) : 0,
    }));

    return res.json({ categories });
  } catch (err) {
    logger.error(`[AnalyticsRoute] GET /categories error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to get category analytics' });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /analytics/languages
// Returns language distribution for today (or a date range).
// ────────────────────────────────────────────────────────────────────────────────
router.get('/languages', async (req, res) => {
  try {
    const { from, to } = req.query;

    let docs;
    if (from && to) {
      docs = await getRangeAnalytics(from, to);
    } else {
      const today = await getDailyAnalytics(todayKey());
      docs = today ? [today] : [];
    }

    const distribution = { en: 0, hi: 0, mr: 0 };
    docs.forEach((doc) => {
      distribution.en += doc.byLanguage?.en || 0;
      distribution.hi += doc.byLanguage?.hi || 0;
      distribution.mr += doc.byLanguage?.mr || 0;
    });

    const total = distribution.en + distribution.hi + distribution.mr;
    const percentages = Object.entries(distribution).map(([lang, count]) => ({
      language: lang,
      count,
      percentage: total > 0 ? parseFloat(((count / total) * 100).toFixed(1)) : 0,
    }));

    return res.json({ distribution, percentages, total });
  } catch (err) {
    logger.error(`[AnalyticsRoute] GET /languages error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to get language analytics' });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /analytics/escalations
// Returns escalation rate trends across dates.
// ────────────────────────────────────────────────────────────────────────────────
router.get('/escalations', async (req, res) => {
  try {
    const { from, to } = req.query;
    const fromDate = from || todayKey();
    const toDate = to || todayKey();

    const docs = await getRangeAnalytics(fromDate, toDate);

    const trend = docs.map((doc) => ({
      date: doc.date,
      totalCalls: doc.totalCalls,
      escalatedCalls: doc.escalatedCalls,
      escalationRate: doc.escalationRate,
    }));

    const avgEscalationRate =
      trend.length > 0
        ? parseFloat(
            (trend.reduce((s, d) => s + d.escalationRate, 0) / trend.length).toFixed(2)
          )
        : 0;

    return res.json({ trend, avgEscalationRate, days: trend.length });
  } catch (err) {
    logger.error(`[AnalyticsRoute] GET /escalations error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to get escalation analytics' });
  }
});

// ────────────────────────────────────────────────────────────────────────────────
// GET /analytics/sentiment
// Returns sentiment distribution for today or a date range.
// ────────────────────────────────────────────────────────────────────────────────
router.get('/sentiment', async (req, res) => {
  try {
    const { from, to } = req.query;

    let docs;
    if (from && to) {
      docs = await getRangeAnalytics(from, to);
    } else {
      const today = await getDailyAnalytics(todayKey());
      docs = today ? [today] : [];
    }

    const counts = { positive: 0, neutral: 0, negative: 0 };
    docs.forEach((doc) => {
      counts.positive += doc.sentimentCounts?.positive || 0;
      counts.neutral += doc.sentimentCounts?.neutral || 0;
      counts.negative += doc.sentimentCounts?.negative || 0;
    });

    const total = counts.positive + counts.neutral + counts.negative;
    const percentages = Object.entries(counts).map(([sentiment, count]) => ({
      sentiment,
      count,
      percentage: total > 0 ? parseFloat(((count / total) * 100).toFixed(1)) : 0,
    }));

    return res.json({ counts, percentages, total });
  } catch (err) {
    logger.error(`[AnalyticsRoute] GET /sentiment error: ${err.message}`);
    return res.status(500).json({ error: 'Failed to get sentiment analytics' });
  }
});

module.exports = router;

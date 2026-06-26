'use strict';

const mongoose = require('mongoose');

const dailyInsightsSchema = new mongoose.Schema({
  date: { type: String, required: true, unique: true }, // YYYY-MM-DD
  topComplaintCategory: { type: String, default: null },
  topLocality: { type: String, default: null },
  escalationRate: { type: Number, default: 0 },
  repeatCallerPercentage: { type: Number, default: 0 },
  departmentMetrics: [{
    department: { type: String, required: true },
    pendingCount: { type: Number, default: 0 },
    resolvedCount: { type: Number, default: 0 },
    averageResolutionTimeHours: { type: Number, default: 0 }
  }],
  emergencyCounts: { type: Number, default: 0 },
  satisfactionScoreAverage: { type: Number, default: 0 },
  languageDistribution: {
    en: { type: Number, default: 0 },
    hi: { type: Number, default: 0 },
    mr: { type: Number, default: 0 }
  }
}, { timestamps: true });

module.exports = mongoose.model('DailyInsights', dailyInsightsSchema);

'use strict';

const mongoose = require('mongoose');

const csatFeedbackSchema = new mongoose.Schema({
  ticketId: { type: String, required: true, index: true },
  callerId: { type: String, required: true },
  resolvedVerified: { type: Boolean, required: true },
  score: { type: Number, min: 1, max: 5 }, // 1=Poor, 5=Excellent
  comments: { type: String },
  sentiment: { type: String, enum: ['positive', 'neutral', 'negative'] },
  callDurationSeconds: { type: Number, default: 0 },
  callTimestamp: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('CSATFeedback', csatFeedbackSchema);

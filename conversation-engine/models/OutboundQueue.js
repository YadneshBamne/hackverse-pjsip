'use strict';

const mongoose = require('mongoose');

const outboundQueueSchema = new mongoose.Schema({
  callId: { type: String, required: true, unique: true }, // UUID v4
  ticketId: { type: String, index: true },
  phone: { type: String, required: true },
  callType: { 
    type: String, 
    enum: ['ticket_follow_up', 'resolution_verification', 'awareness', 'survey', 'emergency_alert'], 
    required: true 
  },
  status: { 
    type: String, 
    enum: ['pending', 'ringing', 'connected', 'machine_detected', 'busy', 'no_answer', 'failed', 'completed'], 
    default: 'pending' 
  },
  attempts: { type: Number, default: 0 },
  maxAttempts: { type: Number, default: 3 },
  nextRetryTime: { type: Date, default: Date.now },
  variables: { type: Map, of: String }, // For dynamic text replacement (e.g. citizenName)
  callLogs: [{
    timestamp: { type: Date, default: Date.now },
    status: String,
    duration: Number,
    recordingPath: String
  }]
}, { timestamps: true });

module.exports = mongoose.model('OutboundQueue', outboundQueueSchema);

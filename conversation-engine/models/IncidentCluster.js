'use strict';

const mongoose = require('mongoose');

const incidentClusterSchema = new mongoose.Schema({
  clusterId: { type: String, required: true, unique: true }, // e.g., CL-2026-road-ward17
  category: { type: String, required: true },
  locality: { type: String, required: true },
  priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'high' },
  status: { type: String, enum: ['active', 'monitoring', 'resolved'], default: 'active' },
  ticketIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Grievance' }],
  affectedCitizensCount: { type: Number, default: 1 },
  lastOccurredAt: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('IncidentCluster', incidentClusterSchema);

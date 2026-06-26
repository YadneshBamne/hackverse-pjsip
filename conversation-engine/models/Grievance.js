'use strict';

/**
 * models/Grievance.js
 * Mongoose schema for citizen grievance/complaint records.
 * Each grievance is linked to a session and assigned a unique ticket ID
 * in the format GRV-YYYY-NNNN (e.g., GRV-2024-0001).
 */

const mongoose = require('mongoose');
const { Schema } = mongoose;

// ── Grievance schema ──────────────────────────────────────────────────────────
const GrievanceSchema = new Schema(
  {
    sessionId: {
      type: String,
      required: true,
      index: true,
    },
    callerId: {
      type: String,
      required: true,
    },
    /** Auto-generated ticket ID in format GRV-YYYY-NNNN */
    ticketId: {
      type: String,
      required: true,
      unique: true,
    },
    category: {
      type: String,
      enum: [
        'road',
        'water',
        'electricity',
        'sanitation',
        'healthcare',
        'education',
        'corruption',
        'noise',
        'drainage',
        'streetlight',
        'garbage',
        'encroachment',
        'public_transport',
        'other'
      ],
      default: 'other',
    },
    department: {
      type: String,
      default: null,
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
    },
    location: {
      type: String,
      default: null,
    },
    citizenName: {
      type: String,
      default: null,
    },
    contactNumber: {
      type: String,
      default: null,
    },
    description: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['open', 'assigned', 'in_progress', 'resolved', 'closed'],
      default: 'open',
    },
    assignedTo: {
      type: String,
      default: null,
    },
    slaDeadline: {
      type: Date,
      default: null,
    },
    escalationLevel: {
      type: Number,
      default: 0,
    },
    isDuplicate: {
      type: Boolean,
      default: false,
    },
    parentTicketId: {
      type: String,
      default: null,
    },
    isRepeatCaller: {
      type: Boolean,
      default: false,
    },
    auditLog: [
      {
        fromStatus: String,
        toStatus: String,
        changedBy: String,
        reason: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    language: {
      type: String,
      default: 'en',
    },
    /** Full conversation text for reference */
    rawTranscript: {
      type: String,
      default: null,
    },
    /** Raw JSON output from LLM extraction */
    extractedData: {
      type: Schema.Types.Mixed,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'grievances',
  }
);

// ── Indexes ───────────────────────────────────────────────────────────────────
GrievanceSchema.index({ category: 1 });
GrievanceSchema.index({ status: 1 });
GrievanceSchema.index({ createdAt: -1 });

// ── Static methods ────────────────────────────────────────────────────────────

/**
 * Generates a unique ticket ID in the format GRV-YYYY-NNNN.
 * Finds the highest existing sequence number for the current year and increments.
 *
 * @returns {Promise<string>} e.g. 'GRV-2024-0001'
 */
GrievanceSchema.statics.generateTicketId = async function () {
  const year = new Date().getFullYear().toString();
  const prefix = `GRV-${year}-`;

  // Find the latest ticket for this year
  const latest = await this.findOne(
    { ticketId: { $regex: `^${prefix}` } },
    { ticketId: 1 },
    { sort: { ticketId: -1 } }
  );

  let seq = 1;
  if (latest && latest.ticketId) {
    const parts = latest.ticketId.split('-');
    const lastSeq = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(lastSeq)) {
      seq = lastSeq + 1;
    }
  }

  // Zero-pad to 4 digits
  const paddedSeq = String(seq).padStart(4, '0');
  return `${prefix}${paddedSeq}`;
};

module.exports = mongoose.model('Grievance', GrievanceSchema);

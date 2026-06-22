// ============================================================
// models/Call.js — MongoDB Call Schema
// ============================================================
// Mongoose "schema" defines the SHAPE and RULES of documents
// stored in a MongoDB collection.
//
// MongoDB doesn't enforce schemas natively (it's schemaless),
// but Mongoose adds schema validation at the application layer.
//
// COLLECTION NAME: "calls" (Mongoose auto-pluralizes "Call" model)
//
// DOCUMENT EXAMPLE:
// {
//   "_id": "6670e8b0a9b2c3d4e5f60001",
//   "channel": "PJSIP/1001-00000001",
//   "uniqueid": "ast-1718700000.1",
//   "caller": "1001",
//   "callee": "1002",
//   "startTime": "2024-06-18T10:00:00.000Z",
//   "answeredAt": "2024-06-18T10:00:05.000Z",
//   "endTime": "2024-06-18T10:02:30.000Z",
//   "duration": 150,
//   "billingSeconds": 145,
//   "status": "completed",
//   "recordingPath": "/data/recordings/call_1002_20240618-100000.wav",
//   "hangupCause": 16,
//   "hangupText": "Normal Clearing",
//   "createdAt": "2024-06-18T10:02:30.000Z",
//   "updatedAt": "2024-06-18T10:02:31.000Z"
// }
// ============================================================

'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;

// ── Call Schema Definition ────────────────────────────────
const callSchema = new Schema(
  {
    // ── Channel identifier ─────────────────────────────
    // Asterisk's internal channel name. Format: PJSIP/EXTEN-HEXID
    // Example: "PJSIP/1001-00000001"
    // Used to correlate multiple AMI events to the same call.
    channel: {
      type: String,
      required: false,  // Not all events include channel
      trim: true
    },

    // ── Unique ID ──────────────────────────────────────
    // Asterisk-generated globally unique call identifier.
    // Format: "hostname-timestamp.sequencenumber"
    // Example: "ast-1718700000.1"
    // Used as a key to link CDR events with earlier events.
    uniqueid: {
      type:  String,
      index: true   // Index for fast CDR lookups (findOneAndUpdate)
    },

    // ── Caller ────────────────────────────────────────
    // The phone number / extension that INITIATED the call.
    // Comes from CALLERID(num) in Asterisk.
    caller: {
      type:     String,
      required: [true, 'Caller is required'],
      trim:     true,
      maxlength: 20
    },

    // ── Callee ─────────────────────────────────────────
    // The phone number / extension that was DIALED.
    callee: {
      type:     String,
      required: [true, 'Callee is required'],
      trim:     true,
      maxlength: 20
    },

    // ── Timestamps ────────────────────────────────────
    startTime: {
      type:     Date,
      required: [true, 'Start time is required'],
      default:  Date.now
    },

    // When the callee ANSWERED the call (null if never answered)
    answeredAt: {
      type:    Date,
      default: null
    },

    endTime: {
      type:    Date,
      default: null
    },

    // ── Duration ──────────────────────────────────────
    // Total call duration in SECONDS (from channel creation to hangup).
    // This includes ring time.
    duration: {
      type:    Number,
      default: 0,
      min:     0
    },

    // Billable/talk time in seconds (only time both parties were connected).
    // This excludes ring time. Null if call was never answered.
    billingSeconds: {
      type:    Number,
      default: null,
      min:     0
    },

    // ── Status ────────────────────────────────────────
    // Human-readable call outcome.
    // ENUM constrains values to prevent typos and enables filtering.
    status: {
      type:    String,
      enum:    [
        'initiated',   // Channel created, not yet ringing
        'ringing',     // Callee's phone is ringing
        'answered',    // Call connected (bridge established)
        'completed',   // Call ended normally (both parties spoke)
        'cancelled',   // Caller hung up before callee answered
        'busy',        // Callee was on another call
        'no-answer',   // Callee didn't pick up within timeout
        'rejected',    // Callee declined the call
        'unavailable', // Callee's endpoint not registered
        'failed',      // Technical failure
        'abandoned',   // Caller hung up while waiting in queue
        'transferred'  // Call was transferred to another party
      ],
      default: 'initiated'
    },

    // ── Hangup cause ──────────────────────────────────
    // Q.850 cause code from SIP BYE message.
    hangupCause: {
      type:    Number,
      default: null
    },

    hangupText: {
      type:    String,
      default: null,
      trim:    true
    },

    // ── Recording ─────────────────────────────────────
    // Absolute path to the WAV recording file inside the container.
    // Example: "/data/recordings/call_1002_20240618-100000.wav"
    // Null if recording was not enabled or failed.
    recordingPath: {
      type:    String,
      default: null,
      trim:    true
    },

    // ── CDR disposition ───────────────────────────────
    // Asterisk CDR disposition string.
    // Values: "ANSWERED", "BUSY", "NO ANSWER", "FAILED", "UNKNOWN"
    disposition: {
      type:    String,
      default: null,
      trim:    true
    },

    // ── Advanced Call State & Direction ────────────────
    callDirection: {
      type:    String,
      enum:    ['inbound', 'outbound'],
      default: 'inbound'
    },

    queueName: {
      type:    String,
      default: null,
      trim:    true
    },

    transferStatus: {
      type:    String,
      enum:    ['none', 'transferred', 'failed'],
      default: 'none'
    },

    ringDuration: {
      type:    Number,
      default: 0,
      min:     0
    },

    // ── Recording Metadata (Phase 5) ───────────────────
    recordingMetadata: {
      fileSize: { type: Number, default: null },
      codec: { type: String, default: null },
      channels: { type: Number, default: null },
      sampleRate: { type: Number, default: null },
      bitRate: { type: Number, default: null },
      duration: { type: Number, default: null },
      transcriptionStatus: {
        type: String,
        enum: ['none', 'pending', 'processing', 'completed', 'failed'],
        default: 'none'
      }
    },

    // ── Layer 2 fields (reserved for AI integration) ──
    // These fields will be populated by the AI layer.
    // Defined here so Layer 1 schema is Layer 2 compatible.
    aiTranscript: {
      type:    String,
      default: null
    },

    aiSummary: {
      type:    String,
      default: null
    },

    aiSentiment: {
      type:    String,
      enum:    ['positive', 'neutral', 'negative', null],
      default: null
    },

    // Layer 2 metadata blob (flexible JSON for AI outputs)
    aiMetadata: {
      type:    Schema.Types.Mixed,
      default: null
    }
  },

  // ── Schema options ──────────────────────────────────────
  {
    // Automatically add createdAt and updatedAt fields
    // mongoose manages these — you don't set them manually
    timestamps: true,

    // Collection name (default would be "calls" anyway, but explicit)
    collection: 'calls',

    // toJSON transform: customize what's returned when calling .toJSON()
    // (e.g., when Express sends it via res.json())
    toJSON: {
      virtuals: true,   // Include virtual properties in JSON output
      transform: (doc, ret) => {
        // Rename _id to id for API consistency
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;  // Remove MongoDB version key
        return ret;
      }
    },

    // toObject: same as toJSON but for .toObject() calls
    toObject: { virtuals: true }
  }
);

// ── Virtual Properties ────────────────────────────────────
// Virtuals are computed properties that are NOT stored in MongoDB.
// They are calculated on-the-fly from other fields.

// "talkTime" — human-readable duration string
// Example: "2m 30s"
callSchema.virtual('talkTime').get(function () {
  if (!this.billingSeconds) return null;
  const minutes = Math.floor(this.billingSeconds / 60);
  const seconds = this.billingSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
});

// "wasAnswered" — boolean convenience property
callSchema.virtual('wasAnswered').get(function () {
  return this.status === 'answered' || this.status === 'completed';
});

// ── Indexes ───────────────────────────────────────────────
// MongoDB indexes speed up queries on frequently searched fields.

// Compound index for the most common query: "all calls by a user, sorted by time"
callSchema.index({ caller: 1, startTime: -1 });

// For "all calls received by a user"
callSchema.index({ callee: 1, startTime: -1 });

// For "all calls in a time range"
callSchema.index({ startTime: -1 });

// For "all calls by status"
callSchema.index({ status: 1 });

// ── Static Methods ─────────────────────────────────────────
// Static methods are called on the MODEL (not on instances).
// Example: Call.getRecentCalls(10)

/**
 * Get most recent N calls.
 */
callSchema.statics.getRecentCalls = function (limit = 20) {
  return this.find({})
    .sort({ startTime: -1 })
    .limit(limit)
    .lean();  // .lean() returns plain JS objects (faster than Mongoose docs)
};

/**
 * Get calls by caller or callee extension.
 */
callSchema.statics.getCallsByExtension = function (extension, limit = 50) {
  return this.find({
    $or: [
      { caller: extension },
      { callee: extension }
    ]
  })
    .sort({ startTime: -1 })
    .limit(limit)
    .lean();
};

/**
 * Get call statistics summary.
 * Uses MongoDB aggregation pipeline for efficient computation.
 */
callSchema.statics.getStats = function () {
  return this.aggregate([
    {
      $group: {
        _id:             null,
        totalCalls:      { $sum: 1 },
        answeredCalls:   { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
        totalDuration:   { $sum: '$duration' },
        avgDuration:     { $avg: '$duration' },
        maxDuration:     { $max: '$duration' }
      }
    },
    {
      $project: {
        _id:             0,
        totalCalls:      1,
        answeredCalls:   1,
        answerRate:      { $round: [{ $multiply: [{ $divide: ['$answeredCalls', '$totalCalls'] }, 100] }, 1] },
        totalDurationSec: '$totalDuration',
        avgDurationSec:  { $round: ['$avgDuration', 0] },
        maxDurationSec:  '$maxDuration'
      }
    }
  ]);
};

// ── Instance Methods ───────────────────────────────────────
// Instance methods are called on a DOCUMENT (an individual call).
// Example: const call = await Call.findById(id); call.markAnswered();

/**
 * Mark this call as answered at the current time.
 */
callSchema.methods.markAnswered = function () {
  this.status     = 'answered';
  this.answeredAt = new Date();
  return this.save();
};

/**
 * Complete this call with duration and recording path.
 */
callSchema.methods.complete = function (recordingPath) {
  this.status   = 'completed';
  this.endTime  = new Date();
  this.duration = Math.round((this.endTime - this.startTime) / 1000);
  if (recordingPath) this.recordingPath = recordingPath;
  return this.save();
};

// ── Model Export ──────────────────────────────────────────
// mongoose.model(modelName, schema) creates the model.
// Mongoose uses modelName to determine collection name ("calls").
const Call = mongoose.model('Call', callSchema);

module.exports = Call;

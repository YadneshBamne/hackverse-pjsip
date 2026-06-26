'use strict';

/**
 * models/CallerProfile.js
 * Mongoose schema for persistent citizen profiles across multiple calls.
 * Stores preferred language, historical grievances, and custom metadata.
 */

const mongoose = require('mongoose');
const { Schema } = mongoose;

const CallerProfileSchema = new Schema(
  {
    callerId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    citizenName: {
      type: String,
      default: null,
    },
    preferredLanguage: {
      type: String,
      enum: ['en', 'hi', 'mr'],
      default: 'en',
    },
    lastCalled: {
      type: Date,
      default: Date.now,
    },
    grievanceHistory: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Grievance',
      },
    ],
    profileMetadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    collection: 'caller_profiles',
  }
);

module.exports = mongoose.model('CallerProfile', CallerProfileSchema);

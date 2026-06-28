'use strict';

const mongoose = require('mongoose');
const { Schema } = mongoose;

const LatencyTimelineSchema = new Schema(
  {
    sessionId: {
      type: String,
      required: true,
      index: true,
    },
    channelId: {
      type: String,
      required: true,
    },
    events: [
      {
        name: {
          type: String,
          required: true,
        },
        timestamp: {
          type: Date,
          default: Date.now,
        },
        metadata: {
          type: Schema.Types.Mixed,
          default: {},
        },
      },
    ],
  },
  {
    timestamps: true,
    collection: 'latency_timelines',
  }
);

module.exports = mongoose.model('LatencyTimeline', LatencyTimelineSchema);

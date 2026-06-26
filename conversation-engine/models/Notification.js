'use strict';

const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }, // Null represents broadcast to all admins/supervisors
  title: { type: String, required: true },
  message: { type: String, required: true },
  priority: { type: String, enum: ['low', 'medium', 'high', 'emergency'], default: 'medium' },
  readStatus: { type: Boolean, default: false },
  category: { type: String, required: true }, // e.g. 'SLA_BREACH', 'NEW_COMPLAINT', 'EMERGENCY'
}, { timestamps: true });

notificationSchema.index({ userId: 1, readStatus: 1 });
notificationSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);

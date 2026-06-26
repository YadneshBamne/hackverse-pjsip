'use strict';

const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  username: { type: String, required: true },
  action: { type: String, required: true, index: true }, // e.g. 'USER_LOGIN', 'TICKET_STATUS_UPDATE'
  targetType: { type: String, default: null }, // e.g. 'Grievance', 'User', 'DepartmentMapping'
  targetId: { type: String, default: null },
  description: { type: String, required: true },
  ipAddress: { type: String, default: null },
  changes: { type: mongoose.Schema.Types.Mixed, default: null } // Stores { oldValue: X, newValue: Y }
}, { timestamps: true });

// Index for fast search of audit history
auditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);

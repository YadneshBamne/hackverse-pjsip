'use strict';

const mongoose = require('mongoose');

const escalationStepSchema = new mongoose.Schema({
  role: { type: String, required: true }, // e.g., 'Junior Engineer PWD', 'Assistant Engineer PWD'
  slaDurationHours: { type: Number, required: true },
  contactInfo: {
    email: { type: String, default: null },
    phone: { type: String, default: null }
  }
});

const departmentMappingSchema = new mongoose.Schema({
  category: {
    type: String,
    required: true,
    unique: true,
    enum: [
      'road', 'water', 'electricity', 'sanitation', 'healthcare', 'education',
      'noise', 'drainage', 'streetlight', 'garbage', 'encroachment',
      'public_transport', 'corruption', 'other'
    ]
  },
  departmentName: { type: String, required: true },
  escalationDepartment: { type: String, required: true },
  defaultPriority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
  defaultSLAHours: { type: Number, default: 72 },
  keywords: [{ type: String }],
  escalationChain: [escalationStepSchema],
  active: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model('DepartmentMapping', departmentMappingSchema);

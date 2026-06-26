'use strict';

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, index: true },
  email: { type: String, required: true, unique: true, index: true },
  password: { type: String, required: true },
  role: { 
    type: String, 
    enum: ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR', 'DEPARTMENT_MANAGER', 'SUPPORT_AGENT', 'ANALYST', 'AUDITOR'], 
    default: 'SUPPORT_AGENT' 
  },
  department: { type: String, default: null }, // e.g. 'water', 'road' (primarily for DEPARTMENT_MANAGER)
  active: { type: Boolean, default: true },
  lastLogin: { type: Date, default: null },
  refreshToken: { type: String, default: null }
}, { timestamps: true });

// Pre-save hook to hash password
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (err) {
    next(err);
  }
});

// Compare password helper method
userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('User', userSchema);

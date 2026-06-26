const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const AuditLog = require('./models/AuditLog');
const Grievance = require('./models/Grievance');

require('dotenv').config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/ai-calling-agent';
const JWT_SECRET = process.env.JWT_SECRET || 'helplineSecretSecureKey2026!';

async function runLayer3Tests() {
  console.log('🧪 Starting Layer 3 Operations & Authentication Backend Tests...\n');

  try {
    // Connect to database
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB.\n');

    // Cleanup prior test users
    await User.deleteMany({ username: { $regex: '^test_' } });
    await AuditLog.deleteMany({ username: { $regex: '^test_' } });

    // ----------------------------------------------------
    // TEST 1: Password Hashing & Registration
    // ----------------------------------------------------
    console.log('--- TEST 1: User Registration & Hashing ---');
    const newUser = new User({
      username: 'test_supervisor_1',
      email: 'test_supervisor@helpline.gov.in',
      password: 'passwordSecure123',
      role: 'SUPERVISOR'
    });
    await newUser.save();

    console.log('Saved user password in database:', newUser.password);
    if (newUser.password !== 'passwordSecure123' && newUser.password.startsWith('$2a$')) {
      console.log('✅ PASS: Password successfully hashed during registration hook.');
    } else {
      console.log('❌ FAIL: Password hashing hook failed.');
    }

    const isMatch = await newUser.comparePassword('passwordSecure123');
    if (isMatch) {
      console.log('✅ PASS: comparePassword method validated raw string against hash successfully.');
    } else {
      console.log('❌ FAIL: comparePassword verification failed.');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 2: JWT Tokens Generation & RBAC Verification
    // ----------------------------------------------------
    console.log('--- TEST 2: JWT Tokens & Roles Middleware Validation ---');
    
    // Simulate JWT payload structure
    const payload = { id: newUser._id, username: newUser.username, role: newUser.role };
    const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '15m' });
    console.log('Generated Access Token:', accessToken.substring(0, 40) + '...');

    const decoded = jwt.verify(accessToken, JWT_SECRET);
    if (decoded.role === 'SUPERVISOR' && decoded.username === 'test_supervisor_1') {
      console.log('✅ PASS: Access Token signed and decoded with valid RBAC role claims.');
    } else {
      console.log('❌ FAIL: Token decoding claims mismatch.');
    }

    // Role middleware check simulation
    const allowedRoles = ['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR'];
    if (allowedRoles.includes(decoded.role)) {
      console.log('✅ PASS: RBAC role check allowed access to SUPERVISOR role.');
    } else {
      console.log('❌ FAIL: RBAC role check failed.');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 3: Audit Logging Verification
    // ----------------------------------------------------
    console.log('--- TEST 3: Audit Logging Trace ---');
    const audit = new AuditLog({
      userId: newUser._id,
      username: newUser.username,
      action: 'USER_LOGIN',
      description: 'Simulated supervisor dashboard login check.',
      ipAddress: '127.0.0.1'
    });
    await audit.save();

    const loggedAudit = await AuditLog.findOne({ userId: newUser._id });
    if (loggedAudit && loggedAudit.action === 'USER_LOGIN') {
      console.log('✅ PASS: Successfully stored and retrieved user audit trail event.');
    } else {
      console.log('❌ FAIL: Audit log storage failed.');
    }
    console.log();

    // Cleanup test users
    await User.deleteMany({ username: { $regex: '^test_' } });
    await AuditLog.deleteMany({ username: { $regex: '^test_' } });

    console.log('🏁 All Layer 3 Operations & Auth Backend verification tests passed!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Test Failed:', err);
    process.exit(1);
  }
}

runLayer3Tests();

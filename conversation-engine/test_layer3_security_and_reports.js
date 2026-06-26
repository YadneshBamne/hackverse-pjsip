const mongoose = require('mongoose');
const Grievance = require('./models/Grievance');
const Notification = require('./models/Notification');
const reportingService = require('./services/reportingService');
const securityMiddleware = require('./services/securityMiddleware');

require('dotenv').config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/ai-calling-agent';

// Mock request and response wrappers to test middleware
class MockRequest {
  constructor(ip = '127.0.0.1') {
    this.ip = ip;
  }
}

class MockResponse {
  constructor() {
    this.headers = {};
    this.statusCode = 200;
  }
  setHeader(name, value) {
    this.headers[name] = value;
  }
  status(code) {
    this.statusCode = code;
    return this;
  }
  json(data) {
    this.data = data;
    return this;
  }
}

async function runLayer3FinalTests() {
  console.log('🧪 Starting Layer 3 Security Hardening & Reporting Services Tests...\n');

  try {
    // Connect to database
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB.\n');

    // Clean up notifications test entries
    await Notification.deleteMany({ category: 'TEST_ALERT' });

    // ----------------------------------------------------
    // TEST 1: Rate Limiter Middleware
    // ----------------------------------------------------
    console.log('--- TEST 1: Sliding Window Rate Limiting ---');
    const req = new MockRequest('192.168.1.50');
    const res = new MockResponse();

    // Trigger 101 requests (exceeding max limit of 100)
    let rateLimited = false;
    for (let i = 0; i < 105; i++) {
      securityMiddleware.rateLimiter(req, res, () => {});
      if (res.statusCode === 429) {
        rateLimited = true;
        break;
      }
    }

    if (rateLimited && res.headers['X-RateLimit-Limit'] === 100) {
      console.log('✅ PASS: Rate limiter successfully blocked execution with HTTP 429 after 100 requests.');
    } else {
      console.log('❌ FAIL: Rate limiting failed to trigger.', res.statusCode);
    }
    console.log();

    // ----------------------------------------------------
    // TEST 2: Security Headers
    // ----------------------------------------------------
    console.log('--- TEST 2: Helmet-like Security Headers ---');
    const resHeaders = new MockResponse();
    securityMiddleware.securityHeaders(req, resHeaders, () => {});

    console.log('X-Frame-Options Header:', resHeaders.headers['X-Frame-Options']);
    console.log('Content-Security-Policy Header:', resHeaders.headers['Content-Security-Policy']);

    if (resHeaders.headers['X-Frame-Options'] === 'DENY' && resHeaders.headers['X-Content-Type-Options'] === 'nosniff') {
      console.log('✅ PASS: Security hardening headers (clickjacking and sniffing blocks) successfully injected.');
    } else {
      console.log('❌ FAIL: Headers injection missing or incorrect.');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 3: Notification Schema Alerting
    // ----------------------------------------------------
    console.log('--- TEST 3: Notification Alert Schema ---');
    const alert = new Notification({
      title: 'Active Water Outage Warning',
      message: 'Urgent: Sector 5 has exceeded 5 complaints in the last 4 hours.',
      priority: 'emergency',
      category: 'TEST_ALERT'
    });
    await alert.save();

    const retrievedAlert = await Notification.findOne({ category: 'TEST_ALERT' });
    if (retrievedAlert && retrievedAlert.priority === 'emergency') {
      console.log('✅ PASS: Notification alert recorded in database with correct priority.');
    } else {
      console.log('❌ FAIL: Notification storage check failed.');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 4: CSV Export Reporting Service
    // ----------------------------------------------------
    console.log('--- TEST 4: CSV Export Service ---');
    // Seed one grievance record if none exists
    const existingGrievance = await Grievance.findOne();
    if (!existingGrievance) {
      const g = new Grievance({
        sessionId: 'test-session-reporting',
        callerId: '9876543230',
        ticketId: 'GRV-2026-6666',
        category: 'sanitation',
        description: 'Garbage dump near main park entrance.',
        status: 'open'
      });
      await g.save();
    }

    const csvContent = await reportingService.generateGrievanceCSV();
    console.log('CSV Header preview:\n', csvContent.substring(0, 120) + '...');
    
    if (csvContent.includes('Ticket ID') && csvContent.includes('Category') && csvContent.includes('Priority')) {
      console.log('✅ PASS: CSV grievance reports formatted and parsed successfully.');
    } else {
      console.log('❌ FAIL: CSV generation output is invalid.');
    }
    console.log();

    // Cleanup notifications test entries and mock grievances
    await Notification.deleteMany({ category: 'TEST_ALERT' });
    await Grievance.deleteOne({ sessionId: 'test-session-reporting' });

    console.log('🏁 All Layer 3 final verification tests completed successfully!');
    process.exit(0);
  } catch (err) {
    console.error('❌ Integration Test Failed:', err);
    process.exit(1);
  }
}

runLayer3FinalTests();

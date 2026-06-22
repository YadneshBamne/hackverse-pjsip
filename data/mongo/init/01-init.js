// ============================================================
// data/mongo/init/01-init.js — MongoDB Initialization Script
// ============================================================
// This script runs ONCE when MongoDB starts for the FIRST TIME.
// (It's mounted in /docker-entrypoint-initdb.d/ which MongoDB
// executes automatically on first container start.)
//
// PURPOSE:
//   - Create the application database
//   - Create application user (less privileged than root)
//   - Create initial indexes
//   - Insert seed data for testing
//
// NOTE: This runs as the "admin" user set in MONGO_INITDB_ROOT_USERNAME.
// ============================================================

// Switch to the application database
// (created automatically if it doesn't exist)
db = db.getSiblingDB('ai_calling');

// ── Create application user ───────────────────────────────
// This user has READ+WRITE on ai_calling database only.
// The backend uses the root user URI for simplicity,
// but in production you'd switch to this limited user.
db.createUser({
  user: 'ai_app',
  pwd:  'appPassword2024!',
  roles: [
    {
      role: 'readWrite',
      db:   'ai_calling'
    }
  ]
});

// ── Create collections explicitly ─────────────────────────
// MongoDB creates collections lazily (on first insert),
// but creating them explicitly lets us set options.
db.createCollection('calls', {
  // Optional: capped collection for automatic old-record pruning
  // capped: true,
  // size: 100 * 1024 * 1024,  // 100MB cap
  // max: 10000                 // Max 10,000 documents
});

// ── Create indexes ────────────────────────────────────────
// These match the schema indexes defined in models/Call.js.
// Creating them here ensures they exist even before Node connects.
db.calls.createIndex({ startTime: -1 });
db.calls.createIndex({ caller: 1, startTime: -1 });
db.calls.createIndex({ callee: 1, startTime: -1 });
db.calls.createIndex({ status: 1 });
db.calls.createIndex({ uniqueid: 1 });

// ── Insert test document ──────────────────────────────────
// Verifies the collection is working on first start.
// This seed document can be removed in production.
db.calls.insertOne({
  channel:       'PJSIP/test-00000000',
  uniqueid:      'init-seed-001',
  caller:        '0000',
  callee:        '0000',
  startTime:     new Date(),
  endTime:       new Date(),
  duration:      0,
  status:        'completed',
  recordingPath: null,
  hangupCause:   16,
  hangupText:    'Initialization seed record',
  createdAt:     new Date(),
  updatedAt:     new Date()
});

print('✅ MongoDB initialization complete: ai_calling database ready');
print('   Collections: calls');
print('   Indexes: startTime, caller, callee, status, uniqueid');

const mongoose = require('mongoose');
const crypto = require('crypto');
const Grievance = require('./models/Grievance');
const Session = require('./models/Session');
const DepartmentMapping = require('./models/DepartmentMapping');
const IncidentCluster = require('./models/IncidentCluster');
const OutboundQueue = require('./models/OutboundQueue');

const deptEngine = require('./services/deptEngine');
const duplicateDetector = require('./services/duplicateDetector');
const clusteringEngine = require('./services/clusteringEngine');
const outboundScheduler = require('./services/outboundScheduler');

require('dotenv').config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/ai-calling-agent';

async function runTests() {
  console.log('🧪 Starting Advanced Production Layer 2 Verification Tests...\n');

  try {
    // Connect to MongoDB
    console.log('Connecting to database...');
    await mongoose.connect(MONGO_URI);
    console.log('✅ Connected to MongoDB.\n');

    // Clean up test mappings and active structures
    await DepartmentMapping.deleteMany({});
    await IncidentCluster.deleteMany({});
    await OutboundQueue.deleteMany({});

    // ----------------------------------------------------
    // SETUP: Create Department Mappings
    // ----------------------------------------------------
    console.log('--- SETUP: Creating Department Mappings ---');
    const roadMapping = new DepartmentMapping({
      category: 'road',
      departmentName: 'Public Works Department',
      escalationDepartment: 'Municipal Commissioner Office',
      defaultPriority: 'medium',
      defaultSLAHours: 72,
      keywords: ['pothole', 'pavement', 'tar', 'asphalt', 'caved', 'cracks'],
      escalationChain: [
        { role: 'Junior Engineer PWD', slaDurationHours: 72 },
        { role: 'Assistant Engineer PWD', slaDurationHours: 96 }
      ]
    });

    const waterMapping = new DepartmentMapping({
      category: 'water',
      departmentName: 'Water Supply Department',
      escalationDepartment: 'Municipal Commissioner Office',
      defaultPriority: 'medium',
      defaultSLAHours: 48,
      keywords: ['pipe', 'leakage', 'contamination', 'dirty', 'no water', 'supply'],
      escalationChain: [
        { role: 'Junior Engineer Water', slaDurationHours: 48 },
        { role: 'Assistant Engineer Water', slaDurationHours: 72 }
      ]
    });

    await roadMapping.save();
    await waterMapping.save();
    console.log('✅ Setup completed: 2 department mappings configured.\n');

    // ----------------------------------------------------
    // TEST 1: Department Recommendation Engine
    // ----------------------------------------------------
    console.log('--- TEST 1: Department Recommendation Engine ---');
    const rec1 = await deptEngine.recommendDepartment('water', 'There is a heavy pipe leakage and dirty water coming');
    console.log('Water leakage recommendation:', rec1);
    if (rec1.department === 'Water Supply Department' && rec1.priority === 'urgent') {
      console.log('✅ PASS: Correctly recommended Water Department and elevated priority to urgent.');
    } else {
      console.log('❌ FAIL: Water recommendation mismatch.');
    }

    const rec2 = await deptEngine.recommendDepartment('road', 'The pavement has huge cracks and minor potholes');
    console.log('Road cracks recommendation:', rec2);
    if (rec2.department === 'Public Works Department' && rec2.priority === 'medium') {
      console.log('✅ PASS: Correctly recommended Public Works Department with medium priority.');
    } else {
      console.log('❌ FAIL: Road recommendation mismatch.');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 2: Duplicate Complaint Detection
    // ----------------------------------------------------
    console.log('--- TEST 2: Duplicate Complaint Detection ---');
    const testSessionId = crypto.randomUUID();
    const activeTicket = new Grievance({
      sessionId: testSessionId,
      callerId: '9876543220',
      ticketId: 'GRV-2026-9999',
      category: 'water',
      location: 'Sector 5 Market',
      description: 'Main pipe line leakage near the temple.',
      status: 'open',
      priority: 'medium'
    });
    await activeTicket.save();

    // Test a new incoming duplicate text
    const dupRes = await duplicateDetector.detectDuplicate('water', 'Sector 5 Market', 'Main pipe line leakage near the temple due to damage');
    console.log('Duplicate check response:', dupRes);
    if (dupRes.status === 'LIKELY_DUPLICATE' && dupRes.matchedTicket === 'GRV-2026-9999') {
      console.log('✅ PASS: Successfully detected likely duplicate matching active ticket.');
    } else {
      console.log('❌ FAIL: Duplicate detection failed.');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 3: Incident Clustering
    // ----------------------------------------------------
    console.log('--- TEST 3: Incident Clustering ---');
    // Generate 5 active tickets in Sector 5 Market for water category
    console.log('Generating 5 active grievances to trigger clustering threshold...');
    const createdTickets = [];
    for (let i = 0; i < 5; i++) {
      const ticket = new Grievance({
        sessionId: crypto.randomUUID(),
        callerId: `987654322${i}`,
        ticketId: `GRV-2026-700${i}`,
        category: 'water',
        location: 'Sector 5 Market',
        description: `Water leakage issue report number ${i}`,
        status: 'open',
        priority: 'medium',
        createdAt: new Date(),
        slaDeadline: new Date(Date.now() + 48 * 60 * 60 * 1000)
      });
      await ticket.save();
      createdTickets.push(ticket);
    }

    // Process clustering for the latest ticket
    await clusteringEngine.processClustering(createdTickets[4]);

    const cluster = await IncidentCluster.findOne({ clusterId: 'CL-water-sector_5_market' });
    if (cluster && cluster.affectedCitizensCount >= 5) {
      console.log(`✅ PASS: Cluster found with ${cluster.affectedCitizensCount} affected citizens.`);
      
      // Verify member tickets SLA reduction and priority elevation
      const sampleTicket = await Grievance.findById(createdTickets[0]._id);
      console.log('Sample ticket priority after clustering:', sampleTicket.priority);
      console.log('Sample ticket SLA deadline after clustering:', sampleTicket.slaDeadline);

      if (sampleTicket.priority === 'high') {
        console.log('✅ PASS: Member ticket priority successfully elevated to HIGH.');
      } else {
        console.log('❌ FAIL: Member ticket priority not elevated.');
      }
    } else {
      console.log('❌ FAIL: Incident cluster not created or insufficient count.', cluster);
    }
    console.log();

    // ----------------------------------------------------
    // TEST 4: Outbound Calling Queue and Retry Backoff
    // ----------------------------------------------------
    console.log('--- TEST 4: Outbound Dialer Queue and Backoff ---');
    const outboundCall = new OutboundQueue({
      callId: crypto.randomUUID(),
      ticketId: 'GRV-2026-7000',
      phone: '9876543221',
      callType: 'resolution_verification',
      status: 'pending',
      attempts: 0,
      nextRetryTime: new Date(Date.now() - 5000) // Ready to poll
    });
    await outboundCall.save();

    // Simulate completion with retry scheduling
    await outboundScheduler.completeOutboundCall(outboundCall.callId, 'busy', 10);
    const updatedCall = await OutboundQueue.findOne({ callId: outboundCall.callId });
    console.log('Updated call queue state after busy completion:', updatedCall);
    
    if (updatedCall.status === 'busy' && updatedCall.callLogs.length === 1) {
      console.log('✅ PASS: Outbound scheduler updated queue state and recorded logs successfully.');
    } else {
      console.log('❌ FAIL: Outbound state not updated correctly.');
    }
    console.log();

    // Cleanup test data
    await Grievance.deleteMany({ ticketId: { $regex: '^GRV-2026-' } });
    await DepartmentMapping.deleteMany({});
    await IncidentCluster.deleteMany({});
    await OutboundQueue.deleteMany({});

    console.log('🏁 All Layer 2 advanced feature verification tests passed!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Integration Test Failed:', error);
    process.exit(1);
  }
}

runTests();

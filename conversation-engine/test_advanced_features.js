const axios = require('axios');
const crypto = require('crypto');

const CONV_URL = 'http://localhost:4000';

async function runTests() {
  console.log('🧪 Starting Advanced Features Integration Tests...\n');

  try {
    // ----------------------------------------------------
    // TEST 1: Prometheus Metrics Endpoint
    // ----------------------------------------------------
    console.log('--- TEST 1: Prometheus Metrics ---');
    const metricsRes = await axios.get(`${CONV_URL}/metrics`);
    if (metricsRes.data.includes('call_center_calls_total')) {
      console.log('✅ PASS: Metrics endpoint is active and Prometheus format is correct.');
    } else {
      console.log('❌ FAIL: Metrics output is invalid.', metricsRes.data);
    }
    console.log();

    // ----------------------------------------------------
    // TEST 2 & 3: Safety Abuse Filter (Warning Strike)
    // ----------------------------------------------------
    console.log('--- TEST 2: Safety Abuse Filter (Warning Strike) ---');
    const sessionId1 = crypto.randomUUID();
    const callerId1 = '9876543210';
    const channelId1 = 'channel-safety-test-1';

    // Start Session
    await axios.post(`${CONV_URL}/session/start`, {
      sessionId: sessionId1,
      callerId: callerId1,
      channelId: channelId1
    });

    // Send warning text (contains gaali)
    const warningRes = await axios.post(`${CONV_URL}/conversation/transcript`, {
      sessionId: sessionId1,
      transcript: 'You are an idiot and a bhikari',
      language: 'en',
      isFinal: true
    });

    const wData = warningRes.data;
    if (wData.action === 'continue' && wData.responseText.includes('professional language')) {
      console.log('✅ PASS: Strike 1 triggered safety warning message.');
    } else {
      console.log('❌ FAIL: Safety warning not triggered.', wData);
    }
    console.log();

    // ----------------------------------------------------
    // TEST 4: Safety Abuse Filter (Escalation Strike)
    // ----------------------------------------------------
    console.log('--- TEST 3: Safety Abuse Filter (Escalation Strike) ---');
    // Send repeated violation
    const escalateRes = await axios.post(`${CONV_URL}/conversation/transcript`, {
      sessionId: sessionId1,
      transcript: 'I will destroy you',
      language: 'en',
      isFinal: true
    });

    const eData = escalateRes.data;
    if (eData.action === 'escalate' && eData.reason.includes('Repeated safety violation')) {
      console.log('✅ PASS: Strike 2 triggered safety escalation.');
    } else {
      console.log('❌ FAIL: Safety escalation failed to trigger.', eData);
    }
    console.log();

    // ----------------------------------------------------
    // TEST 5: Intelligent Priority Scoring & Cross-Call memory
    // ----------------------------------------------------
    console.log('--- TEST 4: Intelligent Priority, SLA & Memory ---');
    const sessionId2 = crypto.randomUUID();
    const callerId2 = '9876543210'; // Same caller to test memory
    const channelId2 = 'channel-priority-test-2';

    // Start Session (Should load CallerProfile created in Test 2)
    await axios.post(`${CONV_URL}/session/start`, {
      sessionId: sessionId2,
      callerId: callerId2,
      channelId: channelId2
    });

    // Send a critical water outage complaint
    const transcriptRes = await axios.post(`${CONV_URL}/conversation/transcript`, {
      sessionId: sessionId2,
      transcript: 'The water in block D is contaminated and dirty and it is a major emergency outage.',
      language: 'en',
      isFinal: true
    });

    console.log('Agent dialog response:', transcriptRes.data.responseText);

    // Wait for async grievance extraction to complete in background (polling up to 15s)
    console.log('Waiting for asynchronous grievance extraction (up to 15s)...');
    let testTicket;
    for (let i = 0; i < 15; i++) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      const ticketsRes = await axios.get(`${CONV_URL}/api/tickets`);
      const tickets = ticketsRes.data;
      testTicket = tickets.find(t => t.sessionId === sessionId2);
      if (testTicket) {
        console.log(`Ticket found after ${i + 1} seconds.`);
        break;
      }
    }

    if (testTicket) {
      console.log('✅ PASS: Ticket created successfully:', testTicket.ticketId);
      console.log(`- Category: ${testTicket.category}`);
      console.log(`- Status: ${testTicket.status}`);
      console.log(`- Priority: ${testTicket.priority}`);
      console.log(`- SLA Deadline: ${testTicket.slaDeadline}`);
      console.log(`- Audit Log Entries: ${testTicket.auditLog.length}`);

      if (testTicket.priority === 'urgent' || testTicket.priority === 'high') {
        console.log('✅ PASS: Priority scoring correctly elevated category & keywords.');
      } else {
        console.log('❌ FAIL: Priority scoring incorrect.');
      }
    } else {
      console.log('❌ FAIL: Ticket was not found in database.');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 6: Supervisor Agent Handoff Assist Brief
    // ----------------------------------------------------
    console.log('--- TEST 5: Supervisor Handoff Assist Brief ---');
    
    // Simulate low confidence escalation trigger
    const handoffRes = await axios.get(`${CONV_URL}/api/handoff/${channelId1}`);
    const handoff = handoffRes.data;

    if (handoff.sessionId === sessionId1 && handoff.ticketId) {
      console.log('✅ PASS: Handoff brief found and populated successfully.');
      console.log(`- Escalation Reason: ${handoff.escalationReason}`);
      console.log(`- Current Sentiment: ${handoff.currentSentiment}`);
      console.log(`- Past Tickets Count: ${handoff.pastTicketsCount}`);
      console.log(`- Dialogue Summary length: ${handoff.dialogueSummary.length} chars`);
    } else {
      console.log('❌ FAIL: Handoff brief is missing or incorrect.', handoff);
    }
    console.log();

    // End Sessions
    await axios.post(`${CONV_URL}/session/end`, { sessionId: sessionId1 });
    await axios.post(`${CONV_URL}/session/end`, { sessionId: sessionId2 });

    console.log('🏁 Integration tests finished.');

  } catch (error) {
    console.error('❌ Test Execution Failed:', error.message);
    if (error.response) {
      console.error('Response data:', error.response.data);
    }
  }
}

runTests();

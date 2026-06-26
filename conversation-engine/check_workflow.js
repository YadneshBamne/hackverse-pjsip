'use strict';
const axios = require('axios');

const BASE_URL = 'http://localhost:4000';

async function testWorkflow() {
  const sessionId = 'test-workflow-' + Math.random().toString(36).substring(7);
  console.log(`Starting Workflow Test Session: ${sessionId}\n`);

  // 1. Session Start
  console.log('--- Turn 0: Session Start ---');
  const startResp = await axios.post(`${BASE_URL}/session/start`, {
    sessionId,
    callerId: 'test-user-9999',
    channelId: 'channel-9999'
  });
  console.log(`Greeting text: "${startResp.data.greetingText}"\n`);

  // Helper to send transcript
  async function sendTurn(text, turnNum) {
    console.log(`--- Turn ${turnNum}: User says "${text}" ---`);
    const resp = await axios.post(`${BASE_URL}/conversation/transcript`, {
      sessionId,
      transcript: text,
      language: 'en',
      isFinal: true
    });
    console.log(`AI Action: ${resp.data.action}`);
    console.log(`AI Response: "${resp.data.responseText}"`);
    console.log(`Detected Intent: ${resp.data.intent} | SubIntent: ${resp.data.subIntent}`);
    
    // Get session status from DB via API
    const statusResp = await axios.get(`${BASE_URL}/session/${sessionId}`);
    console.log(`Active State in DB: ${statusResp.data.profileMetadata?.workflowState}`);
    console.log(`Slots filled: ${JSON.stringify(statusResp.data.profileMetadata?.extractedSlots || {})}\n`);
    return resp.data;
  }

  // 2. Register complaint (issue collection)
  await sendTurn('I want to complain about sanitation. The garbage is not being picked up.', 1);

  // 3. Provide location
  await sendTurn('It is near Sector 4 main park.', 2);

  // 4. Provide details (duration, description)
  await sendTurn('It has been piling up for four days and smells terrible.', 3);

  // 5. Provide name
  await sendTurn('My name is Rahul.', 4);

  // 6. Confirm category
  await sendTurn('Yes, sanitation is correct.', 5);

  // 7. Confirm priority
  await sendTurn('Okay, that sounds fine.', 6);

  // 8. Wait for ticket registration
  await sendTurn('Okay, please register it.', 7);

  // 9. Say thank you/goodbye
  await sendTurn('Thank you, that is all. Goodbye!', 8);
}

testWorkflow().catch(console.error);

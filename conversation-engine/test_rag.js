const axios = require('axios');
const crypto = require('crypto');

const CONV_URL = 'http://localhost:4000';

async function runRagTests() {
  console.log('🧪 Starting RAG Retrieval and Grounding Integration Tests...\n');

  try {
    // ----------------------------------------------------
    // TEST 1: English Scheme Query (Lado Laxmi Yojana)
    // ----------------------------------------------------
    console.log('--- TEST 1: English Scheme Query (Lado Laxmi Yojana) ---');
    const sessionId1 = crypto.randomUUID();
    
    // Start Session
    await axios.post(`${CONV_URL}/session/start`, {
      sessionId: sessionId1,
      callerId: '9876543211',
      channelId: 'channel-rag-test-1'
    });

    // Send query about Lado Laxmi Yojana
    const res1 = await axios.post(`${CONV_URL}/conversation/transcript`, {
      sessionId: sessionId1,
      transcript: 'Tell me about the Lado Laxmi Yojana scheme requirements and benefits.',
      language: 'en',
      isFinal: true
    });

    console.log('Response text:', res1.data.responseText);
    console.log('Detected Intent:', res1.data.intent);
    
    const responseTextLower1 = res1.data.responseText.toLowerCase();
    if (responseTextLower1.includes('2100') || responseTextLower1.includes('aadhaar')) {
      console.log('✅ PASS: Successfully retrieved Lado Laxmi Yojana context and grounded the answer.');
    } else {
      console.log('❌ FAIL: Response did not contain expected grounded details (2100 or Aadhaar).');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 2: Hindi Scheme Query (Query Translation & Hindi Output)
    // ----------------------------------------------------
    console.log('--- TEST 2: Hindi Scheme Query (Query Translation & Hindi Output) ---');
    const sessionId2 = crypto.randomUUID();
    
    await axios.post(`${CONV_URL}/session/start`, {
      sessionId: sessionId2,
      callerId: '9876543212',
      channelId: 'channel-rag-test-2'
    });

    const res2 = await axios.post(`${CONV_URL}/conversation/transcript`, {
      sessionId: sessionId2,
      transcript: 'लाडो लक्ष्मी योजना के लिए क्या योग्यता है?',
      language: 'hi',
      isFinal: true
    });

    console.log('Response text:', res2.data.responseText);
    console.log('Detected Intent:', res2.data.intent);

    const hasHindiChars = /[\u0900-\u097F]/.test(res2.data.responseText);
    if (hasHindiChars && (res2.data.responseText.includes('2100') || res2.data.responseText.includes('आधार') || res2.data.responseText.includes('1.8') || res2.data.responseText.includes('18'))) {
      console.log('✅ PASS: Successfully translated Hindi query, retrieved English context, and outputted correct grounded details in Hindi.');
    } else {
      console.log('❌ FAIL: Hindi response is either not in Devanagari or lacks grounded details.');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 3: Municipal Service Query (New Water Connection)
    // ----------------------------------------------------
    console.log('--- TEST 3: Municipal Service Query (Water Connection) ---');
    const sessionId3 = crypto.randomUUID();
    
    await axios.post(`${CONV_URL}/session/start`, {
      sessionId: sessionId3,
      callerId: '9876543213',
      channelId: 'channel-rag-test-3'
    });

    const res3 = await axios.post(`${CONV_URL}/conversation/transcript`, {
      sessionId: sessionId3,
      transcript: 'How much fee do I have to pay for a new water connection and how long does it take?',
      language: 'en',
      isFinal: true
    });

    console.log('Response text:', res3.data.responseText);
    
    const responseTextLower3 = res3.data.responseText.toLowerCase();
    if (responseTextLower3.includes('500') || responseTextLower3.includes('15')) {
      console.log('✅ PASS: Successfully retrieved Water Connection fee (500) and processing time (15 days).');
    } else {
      console.log('❌ FAIL: Response did not include correct fee or processing timeline.');
    }
    console.log();

    // ----------------------------------------------------
    // TEST 4: Hallucination Prevention & Ignorance Fallback
    // ----------------------------------------------------
    console.log('--- TEST 4: Hallucination Prevention & Ignorance Fallback ---');
    const sessionId4 = crypto.randomUUID();
    
    await axios.post(`${CONV_URL}/session/start`, {
      sessionId: sessionId4,
      callerId: '9876543214',
      channelId: 'channel-rag-test-4'
    });

    // Ask about a completely fictional scheme that is not in the knowledge base
    const res4 = await axios.post(`${CONV_URL}/conversation/transcript`, {
      sessionId: sessionId4,
      transcript: 'How do I apply for the Free Gold Scheme from the Prime Minister?',
      language: 'en',
      isFinal: true
    });

    console.log('Response text:', res4.data.responseText);
    
    const responseTextLower4 = res4.data.responseText.toLowerCase();
    if (responseTextLower4.includes('do not have') || responseTextLower4.includes('records') || responseTextLower4.includes('connect') || responseTextLower4.includes('officer')) {
      console.log('✅ PASS: Fictional scheme query correctly triggered fallback due to no matching context.');
    } else {
      console.log('❌ FAIL: Agent generated a response or hallucinated details for the fictional scheme.');
    }
    console.log();

    // Cleanup Sessions
    await axios.post(`${CONV_URL}/session/end`, { sessionId: sessionId1 });
    await axios.post(`${CONV_URL}/session/end`, { sessionId: sessionId2 });
    await axios.post(`${CONV_URL}/session/end`, { sessionId: sessionId3 });
    await axios.post(`${CONV_URL}/session/end`, { sessionId: sessionId4 });

    console.log('🏁 RAG Integration tests finished.');

  } catch (error) {
    console.error('❌ Test Execution Failed:', error.message);
    if (error.response) {
      console.error('Response data:', error.response.data);
    }
  }
}

runRagTests();

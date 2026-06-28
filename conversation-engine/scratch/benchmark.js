'use strict';

/**
 * benchmark.js
 * Performance Benchmark Framework
 * Simulates call interactions and reports latency statistics from the monitoring API.
 */

const axios = require('axios');
const logger = console;

const CONV_URL = process.env.CONVERSATION_ENGINE_URL || 'http://localhost:4000';

async function run() {
  logger.log('🚀 Starting Voice Pipeline Latency Benchmark...');
  
  // 1. Check if the conversation engine is running and warm
  try {
    const health = await axios.get(`${CONV_URL}/health`, { timeout: 3000 });
    logger.log(`🟢 Service Health: OK (Port: ${health.data.port}, Mongo: ${health.data.mongo?.state})`);
  } catch (err) {
    logger.error(`❌ Could not connect to Conversation Engine at ${CONV_URL}. Make sure the containers are running.`);
    process.exit(1);
  }

  // 2. Simulate a user turn interaction to measure real-world response generation latency
  logger.log('\n🎙️  Simulating user turn interaction: "I want to report a road pothole on Sector 4"...');
  
  const testSessionId = 'bench-session-' + Math.floor(Math.random() * 100000);
  const testChannelId = 'bench-channel-' + Math.floor(Math.random() * 100000);

  try {
    // Start session
    logger.log('⏱️  Sending session/start request...');
    const startStart = Date.now();
    const startRes = await axios.post(`${CONV_URL}/session/start`, {
      sessionId: testSessionId,
      callerId: '9876543210',
      channelId: testChannelId
    });
    const startLatency = Date.now() - startStart;
    logger.log(`✅ Session started in ${startLatency}ms. Greeting WAV: ${startRes.data.greetingWav}`);

    // Send user transcript (complaint)
    logger.log('⏱️  Sending user transcript and measuring LLM + TTS pipeline response time...');
    const turnStart = Date.now();
    const turnRes = await axios.post(`${CONV_URL}/conversation/transcript`, {
      sessionId: testSessionId,
      transcript: 'I want to report a road pothole on Sector 4',
      language: 'en',
      isFinal: true
    });
    const turnLatency = Date.now() - turnStart;
    logger.log(`✅ Turn processed in ${turnLatency}ms.`);
    logger.log(`   Response Intent: ${turnRes.data.intent}`);
    logger.log(`   Response WAV: ${turnRes.data.responseWav}`);

    // End session
    await axios.post(`${CONV_URL}/session/end`, { sessionId: testSessionId });
    logger.log('✅ Simulated session ended.');

  } catch (err) {
    logger.error(`❌ Simulated turn failed: ${err.message}`);
  }

  // 3. Fetch aggregated latency stats from the monitoring API
  logger.log('\n📊 Querying latency statistics from the monitoring database...');
  try {
    const statsRes = await axios.get(`${CONV_URL}/api/v1/monitor/latency/stats`);
    const { success, callsCount, metrics } = statsRes.data;

    if (!success) {
      throw new Error('API reported unsuccessful retrieval');
    }

    logger.log(`📈 Timelines Analyzed: ${callsCount} call sessions`);
    logger.log('\n========================================================================');
    logger.log('               LATENCY BREAKDOWN BENCHMARK (Milliseconds)               ');
    logger.log('========================================================================');
    logger.log(`Pipeline Step        | Average  | P50 (Med) | P95      | P99      `);
    logger.log('---------------------|----------|-----------|----------|--------');
    
    const printRow = (label, stat) => {
      const pad = (s, n) => s.toString().padEnd(n);
      logger.log(`${pad(label, 20)} | ${pad(stat.avg + 'ms', 8)} | ${pad(stat.p50 + 'ms', 9)} | ${pad(stat.p95 + 'ms', 8)} | ${pad(stat.p99 + 'ms', 8)}`);
    };

    printRow('1. STT (Whisper)', metrics.stt);
    printRow('2. LLM (Qwen 3B)', metrics.llm);
    printRow('3. TTS (Piper)', metrics.tts);
    printRow('4. Playback Delay', metrics.playbackDelay);
    logger.log('---------------------|----------|-----------|----------|--------');
    printRow('End-to-End Latency', metrics.endToEnd);
    logger.log('========================================================================');

  } catch (err) {
    logger.error(`❌ Failed to retrieve latency stats: ${err.message}`);
  }
}

run();

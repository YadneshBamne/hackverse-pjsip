'use strict';

/**
 * services/ingestKnowledge.js
 * Ingestion script that parses data/knowledge.json, vectorises it using Qwen 3B,
 * and upserts vectors into Qdrant collections.
 *
 * Runs inside the conversation-engine container:
 *   docker exec -it conversation-engine node services/ingestKnowledge.js
 */

const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
const qdrant = require('./qdrantClient');

// We use 384 dimensions because Ollama's all-minilm model outputs 384-dim embeddings.
const VECTOR_SIZE = 384;

const COLLECTIONS = [
  'government_schemes',
  'municipal_services',
  'grievance_procedures',
  'citizen_documents',
  'ticket_lifecycle',
  'faq_knowledge'
];

async function runIngestion() {
  logger.info('🚀 RAG: Starting knowledge base ingestion...');

  const dataPath = path.join(__dirname, '../data/knowledge.json');
  if (!fs.existsSync(dataPath)) {
    logger.error(`❌ RAG Ingestion: Data file not found at ${dataPath}`);
    process.exit(1);
  }

  const rawData = fs.readFileSync(dataPath, 'utf8');
  let data;
  try {
    data = JSON.parse(rawData);
  } catch (err) {
    logger.error(`❌ RAG Ingestion: Failed to parse JSON: ${err.message}`);
    process.exit(1);
  }

  // Step 1: Recreate collections in Qdrant with correct size
  logger.info('🧹 RAG: Recreating collections in Qdrant...');
  const axios = require('axios');
  const QDRANT_URL = process.env.QDRANT_URL || 'http://qdrant:6333';
  for (const collectionName of COLLECTIONS) {
    try {
      await axios.delete(`${QDRANT_URL}/collections/${collectionName}`, { timeout: 3000 });
      logger.info(`   Deleted old collection: "${collectionName}"`);
    } catch (e) {
      // Ignore if it didn't exist
    }
    await qdrant.ensureCollection(collectionName, VECTOR_SIZE);
  }

  // Step 2: Vectorise and Upload for each collection
  for (const collectionName of COLLECTIONS) {
    const items = data[collectionName];
    if (!items || !Array.isArray(items) || items.length === 0) {
      logger.info(`⏭️ RAG: Skipping empty/missing collection: ${collectionName}`);
      continue;
    }

    logger.info(`✨ RAG: Processing ${items.length} items for collection: "${collectionName}"...`);
    const points = [];
    let idCounter = 1;

    for (const item of items) {
      const textToEmbed = item.content || item.description || item.answer || '';
      if (!textToEmbed) {
        logger.warn(`⚠️ RAG: Item skipped due to empty content in ${collectionName}`);
        continue;
      }

      try {
        logger.info(`   Vectorising point ${idCounter}/${items.length} ...`);
        const vector = await qdrant.getEmbedding(textToEmbed);
        
        points.push({
          id: idCounter++,
          vector: vector,
          payload: {
            ...item,
            ingested_at: new Date().toISOString()
          }
        });
      } catch (embedErr) {
        logger.error(`❌ RAG: Failed to embed item: "${textToEmbed.substring(0, 40)}...": ${embedErr.message}`);
      }
    }

    if (points.length > 0) {
      try {
        await qdrant.upsertPoints(collectionName, points);
        logger.info(`✅ RAG: Uploaded ${points.length} points to "${collectionName}" successfully.`);
      } catch (upsertErr) {
        logger.error(`❌ RAG: Failed to upsert points to "${collectionName}": ${upsertErr.message}`);
      }
    }
  }

  logger.info('🎉 RAG: Ingestion pipeline run completed successfully!');
  process.exit(0);
}

runIngestion().catch(err => {
  logger.error(`❌ RAG Ingestion crashed: ${err.message}`);
  process.exit(1);
});

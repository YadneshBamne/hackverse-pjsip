'use strict';

/**
 * services/qdrantClient.js
 * Qdrant REST Vector Database Client.
 * Handles collection creation, point upsert, search queries,
 * and calls Ollama to generate query embeddings.
 */

const axios = require('axios');
const logger = require('../utils/logger');

const QDRANT_URL = process.env.QDRANT_URL || 'http://qdrant:6333';
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://llm:11434';
const EMBED_MODEL = 'all-minilm'; // Use all-minilm for fast, local 384-dim embeddings

/**
 * Fetches vector embeddings for a given text from Ollama.
 * @param {string} text
 * @returns {Promise<number[]>}
 */
async function getEmbedding(text) {
  try {
    const response = await axios.post(`${OLLAMA_URL}/api/embeddings`, {
      model: EMBED_MODEL,
      prompt: text,
    }, { timeout: 30000 });
    return response.data.embedding;
  } catch (err) {
    logger.error(`[Qdrant] Embedding generation failed: ${err.message}`);
    throw err;
  }
}

/**
 * Creates a Qdrant collection if it does not exist.
 * @param {string} collectionName
 * @param {number} size - Vector size (typically 896 or 1024 for Qwen embedding)
 * @returns {Promise<void>}
 */
async function ensureCollection(collectionName, size = 896) {
  try {
    // Check if collection exists
    const listRes = await axios.get(`${QDRANT_URL}/collections`, { timeout: 3000 });
    const collections = listRes.data.result?.collections || [];
    const exists = collections.some(col => col.name === collectionName);

    if (exists) {
      logger.info(`[Qdrant] Collection '${collectionName}' already exists.`);
      return;
    }

    logger.info(`[Qdrant] Creating collection '${collectionName}' with size ${size} ...`);
    await axios.put(`${QDRANT_URL}/collections/${collectionName}`, {
      vectors: {
        size: size,
        distance: 'Cosine',
      },
    }, { timeout: 5000 });
    logger.info(`[Qdrant] Collection '${collectionName}' created successfully.`);
  } catch (err) {
    logger.warn(`[Qdrant] Failed to ensure collection '${collectionName}': ${err.message}. It might be offline.`);
  }
}

/**
 * Upserts a list of points (vector + payload) to Qdrant.
 * @param {string} collectionName
 * @param {Array<{id: string|number, vector: number[], payload: object}>} points
 * @returns {Promise<void>}
 */
async function upsertPoints(collectionName, points) {
  try {
    await axios.put(`${QDRANT_URL}/collections/${collectionName}/points`, {
      points: points.map(pt => ({
        id: pt.id,
        vector: pt.vector,
        payload: pt.payload
      }))
    }, { timeout: 5000 });
    logger.info(`[Qdrant] Upserted ${points.length} points to collection '${collectionName}'.`);
  } catch (err) {
    logger.error(`[Qdrant] Upsert failed for collection '${collectionName}': ${err.message}`);
    throw err;
  }
}

/**
 * Searches the collection for nearest vectors.
 * @param {string} collectionName
 * @param {string} queryText
 * @param {number} limit
 * @returns {Promise<Array<{payload: object, score: number}>>}
 */
async function searchKnowledge(collectionName, queryText, limit = 3) {
  try {
    const vector = await getEmbedding(queryText);
    const searchRes = await axios.post(`${QDRANT_URL}/collections/${collectionName}/points/search`, {
      vector: vector,
      limit: limit,
      with_payload: true,
    }, { timeout: 15000 });

    return searchRes.data.result || [];
  } catch (err) {
    logger.warn(`[Qdrant] Search failed for query '${queryText}': ${err.message}`);
    return []; // Return empty array to fallback to regular LLM response
  }
}

module.exports = {
  getEmbedding,
  ensureCollection,
  upsertPoints,
  searchKnowledge
};

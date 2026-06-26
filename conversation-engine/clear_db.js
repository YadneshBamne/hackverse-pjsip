/**
 * clear_db.js — Utility script to clear all MongoDB collections
 *
 * Runs inside the conversation-engine container:
 *   docker exec -it conversation-engine node clear_db.js
 */

const mongoose = require('mongoose');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config();

const mongoUri = process.argv[2] || process.env.MONGO_URI || 'mongodb://localhost:27017/ai_calling';

console.log(`🔌 Connecting to MongoDB at: ${mongoUri}`);

async function clearDatabase() {
  try {
    await mongoose.connect(mongoUri);
    console.log('✅ Connected successfully.');

    // Get all collections actually present in the MongoDB database
    const dbCollections = await mongoose.connection.db.listCollections().toArray();
    
    if (dbCollections.length === 0) {
      console.log('ℹ️ No collections exist on disk in the current database.');
      return;
    }

    console.log(`\nFound ${dbCollections.length} collections on disk. Starting cleanup...\n`);

    for (const col of dbCollections) {
      const collectionName = col.name;
      // Skip system collections
      if (collectionName.startsWith('system.')) continue;
      
      console.log(`🧹 Clearing collection: "${collectionName}"...`);
      
      // deleteMany({}) deletes all documents inside the collection but preserves
      // the collection itself and its indexes. This is highly recommended to 
      // avoid index-recreation overhead.
      const result = await mongoose.connection.db.collection(collectionName).deleteMany({});
      
      console.log(`   ✅ Cleared. Deleted ${result.deletedCount} documents.`);
    }

    console.log('\n🎉 All MongoDB collections have been cleared successfully!');
  } catch (error) {
    console.error('❌ Error clearing database:', error);
  } finally {
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB.');
    process.exit(0);
  }
}

clearDatabase();

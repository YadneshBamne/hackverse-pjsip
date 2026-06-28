'use strict';
const mongoose = require('mongoose');

async function main() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/hackverse';
  console.log('Connecting to MongoDB inside container...');
  await mongoose.connect(uri);
  
  const Grievance = mongoose.model('Grievance', new mongoose.Schema({}, { strict: false }));
  
  const allGrievances = await Grievance.find({});
  console.log(`Total grievances in DB: ${allGrievances.length}`);
  
  allGrievances.forEach(g => {
    console.log(`Ticket: ${g.ticketId}, Status: ${g.status}, Location: ${g.location}, Category: ${g.category}`);
  });
  
  await mongoose.disconnect();
}

main().catch(console.error);

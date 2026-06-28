'use strict';
const mongoose = require('mongoose');

async function main() {
  const uri = process.env.MONGO_URI || 'mongodb://localhost:27017/hackverse';
  console.log('Connecting to MongoDB...');
  await mongoose.connect(uri);
  
  const Grievance = mongoose.model('Grievance', new mongoose.Schema({}, { strict: false }));
  const IncidentCluster = mongoose.model('IncidentCluster', new mongoose.Schema({}, { strict: false }));
  
  // 1. Update existing grievances to have locations near Thane
  const grievances = await Grievance.find({});
  console.log(`Updating ${grievances.length} grievances with Thane locations...`);
  
  const locations = [
    'Naupada, Thane',
    'Majiwada, Thane',
    'Ghodbunder Road, Thane',
    'Wagle Estate, Thane',
    'Vartak Nagar, Thane',
    'Kopri, Thane',
    'Hiranandani Estate, Thane',
    'Kalwa, Thane',
    'Mumbra, Thane',
    'Upvan Lake, Thane'
  ];
  
  for (let i = 0; i < grievances.length; i++) {
    const loc = locations[i % locations.length];
    const status = i % 3 === 0 ? 'in_progress' : 'open';
    await Grievance.updateOne(
      { _id: grievances[i]._id },
      { $set: { location: loc, status: status } }
    );
  }
  console.log('Updated grievances locations.');
  
  // 2. Seed active clusters
  console.log('Clearing existing clusters...');
  await IncidentCluster.deleteMany({});
  
  const clusters = [
    {
      clusterId: 'CL-2026-water-majiwada',
      category: 'water',
      locality: 'Majiwada, Thane',
      priority: 'urgent',
      status: 'active',
      affectedCitizensCount: 8,
      lastOccurredAt: new Date()
    },
    {
      clusterId: 'CL-2026-road-naupada',
      category: 'road',
      locality: 'Naupada, Thane',
      priority: 'high',
      status: 'active',
      affectedCitizensCount: 5,
      lastOccurredAt: new Date()
    },
    {
      clusterId: 'CL-2026-elec-ghodbunder',
      category: 'electricity',
      locality: 'Ghodbunder Road, Thane',
      priority: 'medium',
      status: 'active',
      affectedCitizensCount: 7,
      lastOccurredAt: new Date()
    },
    {
      clusterId: 'CL-2026-sanitation-mumbra',
      category: 'sanitation',
      locality: 'Mumbra, Thane',
      priority: 'urgent',
      status: 'active',
      affectedCitizensCount: 11,
      lastOccurredAt: new Date()
    },
    {
      clusterId: 'CL-2026-garbage-kalwa',
      category: 'sanitation',
      locality: 'Kalwa, Thane',
      priority: 'high',
      status: 'active',
      affectedCitizensCount: 6,
      lastOccurredAt: new Date()
    }
  ];
  
  console.log('Seeding clusters...');
  await IncidentCluster.insertMany(clusters);
  console.log('Seeding completed successfully!');
  
  await mongoose.disconnect();
}

main().catch(console.error);

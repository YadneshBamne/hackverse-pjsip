'use strict';

const mongoose = require('mongoose');
const User = require('./models/User');
require('dotenv').config({ path: '../.env' });

const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.error('MONGO_URI is missing from env.');
  process.exit(1);
}

async function seed() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected to MongoDB.');

    // Delete existing admin user if exists
    await User.deleteOne({ username: 'admin' });
    console.log('Cleared existing admin accounts if any.');

    const admin = new User({
      username: 'admin',
      email: 'admin@helpline.gov.in',
      password: 'passwordSecure123',
      role: 'SUPER_ADMIN',
      active: true
    });

    await admin.save();
    console.log('✅ Success: Admin account created.');
    console.log('Username: admin');
    console.log('Password: passwordSecure123');
    console.log('RoleLevel: SUPER_ADMIN');

    await mongoose.connection.close();
  } catch (err) {
    console.error('Seeding failed:', err);
    process.exit(1);
  }
}

seed();

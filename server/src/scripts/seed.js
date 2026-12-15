// Usage: npm run seed            -> first admin, settings, 3 courts (safe to run again)
//        npm run seed:samples    -> also adds sample customers and add-ons
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import env from '../config/env.js';
import User from '../models/User.js';
import Court from '../models/Court.js';
import Customer from '../models/Customer.js';
import AddonItem from '../models/AddonItem.js';
import Setting from '../models/Setting.js';
import Slot from '../models/Slot.js';
import Reservation from '../models/Reservation.js';
import { getWalkInGuest } from '../services/customerService.js';

const withSamples = process.argv.includes('--samples');
const adminUsername = (process.env.SEED_ADMIN_USERNAME || 'admin').toLowerCase();
const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'ChangeMe123!';

await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
await Promise.all([Slot.init(), Reservation.init()]); // build the unique indexes

if (!(await User.exists({ username: adminUsername }))) {
  await User.create({
    name: 'Administrator',
    username: adminUsername,
    passwordHash: await bcrypt.hash(adminPassword, 12),
    role: 'admin',
  });
  console.log(`Created admin user "${adminUsername}". Change the password after first login.`);
} else {
  console.log(`Admin user "${adminUsername}" already exists.`);
}

await Setting.getMain();
console.log('Settings ready.');

const courts = [
  { name: 'Court 1', type: 'outdoor', offPeakRate: 300, peakRate: 400 },
  { name: 'Court 2', type: 'outdoor', offPeakRate: 300, peakRate: 400 },
  { name: 'Court 3', type: 'indoor', offPeakRate: 400, peakRate: 500 },
];
for (const c of courts) {
  await Court.updateOne({ name: c.name }, { $setOnInsert: c }, { upsert: true });
}
console.log('Courts ready.');

await getWalkInGuest();
console.log('Walk-in guest customer ready.');

if (withSamples) {
  const addons = [
    { name: 'Paddle rental', unitPrice: 100 },
    { name: 'Ball rental', unitPrice: 50 },
  ];
  for (const a of addons) await AddonItem.updateOne({ name: a.name }, { $setOnInsert: a }, { upsert: true });

  const customers = [
    { fullName: 'Maria Santos', contactNumber: '09171234567' },
    { fullName: 'Jun Reyes', contactNumber: '09181234567', notes: 'Regular, prefers Court 2' },
    { fullName: 'Ana Cruz', contactNumber: '09191234567' },
  ];
  for (const c of customers) {
    await Customer.updateOne({ fullName: c.fullName }, { $setOnInsert: c }, { upsert: true });
  }
  console.log('Sample add-ons and customers ready.');
}

await mongoose.disconnect();

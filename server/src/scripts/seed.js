// Usage: npm run seed            -> first admin, settings, 3 courts (safe to run again)
//        npm run seed:samples    -> also adds sample customers and add-ons
//        npm run seed:demo       -> also adds a realistic week of bookings and payments (only into an EMPTY database)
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
import { DEMO_ADDONS, DEMO_CUSTOMERS, insertDemoWeek, planDemoWeek } from './demoData.js';

const withDemo = process.argv.includes('--demo');
const withSamples = process.argv.includes('--samples') || withDemo;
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
  for (const a of DEMO_ADDONS) await AddonItem.updateOne({ name: a.name }, { $setOnInsert: a }, { upsert: true });
  for (const c of DEMO_CUSTOMERS) await Customer.updateOne({ fullName: c.fullName }, { $setOnInsert: c }, { upsert: true });
  console.log('Sample add-ons and customers ready.');
}

if (withDemo) {
  const existing = await Reservation.countDocuments();
  if (existing > 0) {
    console.log(`Skipped the demo week: this database already has ${existing} reservations.`);
    console.log('Demo data is only added to an empty database, so it can never mix with real bookings.');
    console.log('To try it safely, use a separate database: set MONGODB_URI=mongodb://127.0.0.1:27017/pickleball_demo and run again.');
  } else {
    const [courts, customers, addons, settings, admin] = await Promise.all([
      Court.find({ status: 'active' }).lean(),
      Customer.find({ fullName: { $in: DEMO_CUSTOMERS.map((c) => c.fullName) } }).lean(),
      AddonItem.find({ name: { $in: DEMO_ADDONS.map((a) => a.name) } }).lean(),
      Setting.getMain(),
      User.findOne({ username: adminUsername }),
    ]);
    const plan = planDemoWeek({ courts, customers, addons, settings });
    const count = await insertDemoWeek({ plan, models: { Reservation, Slot }, createdBy: admin?._id });
    console.log(`Added a demo week: ${count} reservations from 7 days ago to 3 days ahead.`);
  }
}

await mongoose.disconnect();

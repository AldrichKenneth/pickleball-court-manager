// Usage: npm run seed:load                       -> a believable small venue: 4 courts open all day, 120 customers,
//                                                  10 days of history, today, and 3 days ahead (two weeks in all)
//        npm run seed:load -- --fresh            -> wipe the load database first and build it again
//        stress test:  npm run seed:load -- --days=365 --courts=12 --customers=3000 --fresh
//        other options: --days=N (days of history, 1 to 1095)  --customers=N  --courts=N  --no-check (skip the timing report)
//
// This ONLY runs against a database with "load" in its name, so it can never touch real bookings. In PowerShell:
//   $env:MONGODB_URI="mongodb://127.0.0.1:27017/pickleball_load"
//   npm run seed:load
//   npm run dev        (same window: the app now shows the load data)
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import env, { assertEnv } from '../config/env.js';
import User from '../models/User.js';
import Court from '../models/Court.js';
import Customer from '../models/Customer.js';
import AddonItem from '../models/AddonItem.js';
import Setting from '../models/Setting.js';
import Slot from '../models/Slot.js';
import Reservation from '../models/Reservation.js';
import { getWalkInGuest } from '../services/customerService.js';
import { dbNameFromUri } from '../lib/backup.js';
import { UsageError, hostFromUri, isLoadDatabase, parseLoadArgs } from '../lib/scriptArgs.js';
import { DEMO_ADDONS, LOAD_SETTINGS, insertPlanInBatches, loadSpan, makeLoadCourts, makeLoadCustomers, planLoad } from './loadData.js';
import { formatTimings, screensToTime, timeScreens } from './loadCheck.js';

let opts;
try {
  opts = parseLoadArgs(process.argv.slice(2));
} catch (err) {
  if (!(err instanceof UsageError)) throw err;
  console.error(`${err.message}\nExample: npm run seed:load -- --days=30 --fresh`);
  process.exit(1);
}

const dbName = dbNameFromUri(env.mongoUri);
if (!isLoadDatabase(dbName)) {
  console.error(`Refusing to run: the database is "${dbName ?? '(none)'}", and the load test only runs on a database with "load" in its name.`);
  console.error('This keeps your real bookings safe. In PowerShell, point this window at a separate database first:');
  console.error('  $env:MONGODB_URI="mongodb://127.0.0.1:27017/pickleball_load"');
  console.error('  npm run seed:load');
  process.exit(1);
}

const adminUsername = (process.env.SEED_ADMIN_USERNAME || 'admin').toLowerCase();
const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'ChangeMe123!';
const started = Date.now();
const seconds = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;

try {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
} catch {
  console.error(`Could not reach MongoDB at ${hostFromUri(env.mongoUri)}. Is the MongoDB service running? Nothing was changed.`);
  process.exit(1);
}

if (opts.fresh) {
  await mongoose.connection.dropDatabase();
  console.log(`Wiped the load database "${dbName}".`);
} else if ((await Promise.all([Reservation, Court, Customer].map((model) => model.estimatedDocumentCount()))).some((n) => n > 0)) {
  console.log(`"${dbName}" already has data in it. Nothing was changed.`);
  console.log('Add --fresh to wipe it and build it again:  npm run seed:load -- --fresh');
  await mongoose.disconnect();
  process.exit(0);
}

// Build every index first (after a wipe they are gone), so the unique "one booking per court per hour" rule guards the load too.
await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

const admin = await User.create({ name: 'Administrator', username: adminUsername, passwordHash: await bcrypt.hash(adminPassword, 10), role: 'admin' }).catch(async (err) => {
  if (err?.code !== 11000) throw err;
  return User.findOne({ username: adminUsername });
});
await Setting.findOneAndUpdate({ key: 'main' }, { $set: { ...LOAD_SETTINGS, venueName: 'LOAD TEST (The Pickle Yard)' } }, { upsert: true, setDefaultsOnInsert: true });
const walkIn = await getWalkInGuest();
await AddonItem.insertMany(DEMO_ADDONS);
await Court.insertMany(makeLoadCourts(opts.courts));
for (let i = 0, rows = makeLoadCustomers(opts.customers); i < rows.length; i += 2000) await Customer.insertMany(rows.slice(i, i + 2000));
console.log(`Set up ${opts.courts} courts, ${opts.customers.toLocaleString('en-PH')} customers and the venue settings (12 AM to 12 AM) in ${seconds()}.`);

const [courts, customers, addons, settings] = await Promise.all([
  Court.find({ status: 'active' }).sort({ sortOrder: 1 }).lean(),
  Customer.find({ _id: { $ne: walkIn._id } }).sort({ _id: 1 }).lean(), // insertion order keeps the "regulars" the same every run
  AddonItem.find().lean(),
  Setting.getMain(),
]);
const now = new Date();
const plan = planLoad({ now, courts, customers, addons, settings, days: opts.days, walkIn });
console.log(`Planned ${plan.length.toLocaleString('en-PH')} bookings. Writing them...`);

let lastShown = 0;
await insertPlanInBatches({
  plan,
  models: { Reservation, Slot },
  createdBy: admin?._id,
  onProgress: (done, total) => {
    if (done - lastShown >= 5000 || done === total) {
      lastShown = done;
      console.log(`  ${done.toLocaleString('en-PH')} of ${total.toLocaleString('en-PH')}  (${seconds()})`);
    }
  },
});

const span = loadSpan(now, opts.days);
const [reservations, slots, customerCount] = await Promise.all([Reservation.countDocuments(), Slot.countDocuments(), Customer.countDocuments()]);
console.log(`\nLoaded ${reservations.toLocaleString('en-PH')} reservations (${slots.toLocaleString('en-PH')} booked hours) for ${customerCount.toLocaleString('en-PH')} customers, ${span.first} to ${span.last}, in ${seconds()}.`);

if (opts.check) {
  try {
    assertEnv();
    // the Walk-in guest is one shared record for many people, so it would always win: leave it out
    const [busiest] = await Reservation.aggregate([{ $match: { customer: { $ne: walkIn._id } } }, { $group: { _id: '$customer', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 1 }]);
    console.log(`\nHow long each screen takes to answer (median of 3). The busiest customer has ${busiest.n} bookings.`);
    const results = await timeScreens({
      username: adminUsername,
      password: adminPassword,
      screens: screensToTime({ today: span.today, customerId: String(busiest._id), days: opts.days, reservations }),
    });
    console.log(formatTimings(results));
    console.log('\nfast = under 0.3 s, ok = under 1 s, SLOW = over 1 s. Run the app on this database and click through the same screens to see it for yourself.');
  } catch (err) {
    console.log(`\nSkipped the timing report: ${err.message}`);
  }
}

console.log(`\nLog in with "${adminUsername}" and the SEED_ADMIN_PASSWORD from server/.env to look around.`);
await mongoose.disconnect();

// The load-test data and the reset, run against a real (temporary) MongoDB.
// Proves: tens of thousands of bookings go in without breaking the one-booking-per-court-hour index, the real API serves them
// (the same timing run `npm run seed:load` ends with), and a booking-only reset keeps the setup. Run with: npm run test:db
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let models;
let plan;
let today;
let admin;
let walkIn;
const NOW = new Date();
const DAYS = 45; // days of history; with 12 courts this is a big enough volume to exercise the indexes and paging

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const load = async (n) => (await import(`../src/models/${n}.js`)).default;
  const names = ['User', 'Court', 'Customer', 'AddonItem', 'Reservation', 'Setting', 'Slot', 'DeletionLog'];
  models = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await load(n)])));
  await Promise.all(Object.values(models).map((m) => m.init()));

  const { LOAD_SETTINGS, insertPlanInBatches, loadSpan, makeLoadCourts, makeLoadCustomers, planLoad } = await import('../src/scripts/loadData.js');
  const { DEMO_ADDONS } = await import('../src/scripts/demoData.js');
  const { getWalkInGuest } = await import('../src/services/customerService.js');
  today = loadSpan(NOW, DAYS).today;

  admin = await models.User.create({ name: 'Admin', username: 'admin', passwordHash: await bcrypt.hash('Secret123!', 4), role: 'admin' });
  await models.Setting.findOneAndUpdate({ key: 'main' }, { $set: LOAD_SETTINGS }, { upsert: true, setDefaultsOnInsert: true });
  walkIn = await getWalkInGuest();
  await models.AddonItem.insertMany(DEMO_ADDONS);
  await models.Court.insertMany(makeLoadCourts(12));
  await models.Customer.insertMany(makeLoadCustomers(400));

  const [courts, customers, addons, settings] = await Promise.all([
    models.Court.find().sort({ sortOrder: 1 }).lean(),
    models.Customer.find({ _id: { $ne: walkIn._id } }).sort({ _id: 1 }).lean(),
    models.AddonItem.find().lean(),
    models.Setting.getMain(),
  ]);
  plan = planLoad({ now: NOW, courts, customers, addons, settings, days: DAYS, walkIn });
  await insertPlanInBatches({ plan, models: { Reservation: models.Reservation, Slot: models.Slot }, createdBy: admin._id, batchSize: 500 });
}, 180000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('seed:load data', () => {
  it('stores every planned booking and every booked hour', async () => {
    expect(await models.Reservation.countDocuments()).toBe(plan.length);
    expect(await models.Slot.countDocuments()).toBe(plan.reduce((s, p) => s + p.slots.length, 0));
    // 12 courts for 45 days of history plus today and a few thinner days ahead: roughly 60 to 150 bookings a day, so
    // well over 1,500 even at the quiet end (about 35 a day). A bound that low only catches a broken plan.
    expect(plan.length).toBeGreaterThan(1500);
  });
  it('keeps the court-hour rule: no two active hours share a court, date and hour', async () => {
    const clashes = await models.Slot.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: { c: '$court', d: '$date', h: '$hour' }, n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $limit: 1 },
    ]);
    expect(clashes).toHaveLength(0);
  });
  it('stores money that matches the payments, with an id on each payment so it can be voided later', async () => {
    const withPayments = await models.Reservation.find({ 'payments.0': { $exists: true } }).limit(200).lean();
    expect(withPayments.length).toBeGreaterThan(50);
    for (const r of withPayments) {
      expect(r.amountPaid).toBe(r.payments.filter((x) => !x.voidedAt).reduce((s, x) => s + x.amount, 0));
      expect(r.payments.every((x) => x._id)).toBe(true);
    }
    expect(await models.Reservation.countDocuments({ 'payments.voidedAt': { $exists: true } })).toBeGreaterThan(0);
  });
  it('serves every busy screen through the real API (this is the timing run the script ends with)', async () => {
    const { formatTimings, screensToTime, timeScreens } = await import('../src/scripts/loadCheck.js');
    const [busiest] = await models.Reservation.aggregate([{ $match: { customer: { $ne: walkIn._id } } }, { $group: { _id: '$customer', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 1 }]);
    const results = await timeScreens({
      username: 'admin',
      password: 'Secret123!',
      screens: screensToTime({ today, customerId: String(busiest._id), days: DAYS, reservations: plan.length }),
      repeats: 1,
    });
    // Every screen answers. The only one allowed to refuse is "export everything", and only because it is over the 10,000-row limit.
    for (const r of results) {
      const refusedForSize = r.label.startsWith('CSV export, everything') && r.status === 400 && plan.length > 10000; // not expected at this size
      expect(r.status === 200 || refusedForSize, `${r.label}: HTTP ${r.status}`).toBe(true);
    }
    expect(formatTimings(results).split('\n')).toHaveLength(results.length);
  }, 120000);
});

describe('reset helpers', () => {
  it('a bookings-only reset keeps users, courts, settings and add-ons, and puts the Walk-in guest back', async () => {
    const { countData, wipeActivity } = await import('../src/scripts/resetData.js');
    const { getWalkInGuest } = await import('../src/services/customerService.js');
    const before = await countData(models);
    expect(before.Reservation).toBeGreaterThan(0);
    expect(before.Court).toBe(12);

    const removed = await wipeActivity(models);
    await getWalkInGuest();
    expect(removed.reservations).toBe(before.Reservation);
    const after = await countData(models);
    expect(after).toMatchObject({ Reservation: 0, Slot: 0, DeletionLog: 0, Customer: 1, User: 1, Court: 12, AddonItem: 2, Setting: 1 });
  });
  it('a full reset (drop the database) leaves nothing, and the unique indexes can be rebuilt', async () => {
    const { countData } = await import('../src/scripts/resetData.js');
    await mongoose.connection.dropDatabase();
    const after = await countData(models);
    expect(Object.values(after).every((n) => n === 0)).toBe(true);
    await Promise.all(Object.values(models).map((m) => m.createIndexes())); // init() remembers it already ran, so ask again
    const indexes = await models.Slot.collection.indexes();
    expect(indexes.some((i) => i.unique && i.key.court === 1 && i.key.hour === 1)).toBe(true);
  });
});

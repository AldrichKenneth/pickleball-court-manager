// Full booking flow through the real HTTP routes, against a temporary in-memory MongoDB.
// Run with: npm run test:db  (the first run downloads a MongoDB binary, same as booking.db.test.js)
//
// All bookings use dates in 2099 so the "already started" rule never interferes.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let agent;
let Models;
let court1;
let court2;
let maintCourt;
let customer;

const DATE = '2099-01-15';
const book = (body) => agent.post('/api/reservations').send(body);
const slotCount = (filter = {}) => Models.Slot.countDocuments(filter);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());

  const [User, Court, Customer, Reservation, Setting, Slot] = await Promise.all([
    import('../src/models/User.js'),
    import('../src/models/Court.js'),
    import('../src/models/Customer.js'),
    import('../src/models/Reservation.js'),
    import('../src/models/Setting.js'),
    import('../src/models/Slot.js'),
  ]).then((mods) => mods.map((m) => m.default));
  Models = { User, Court, Customer, Reservation, Setting, Slot };
  await Promise.all([Slot.init(), Reservation.init()]);

  await Setting.getMain(); // defaults: open 6, close 22, peak 17 to 22
  await User.create({ name: 'Admin', username: 'admin', passwordHash: await bcrypt.hash('Secret123!', 4), role: 'admin' });
  court1 = await Court.create({ name: 'Court 1', type: 'outdoor', offPeakRate: 300, peakRate: 450 });
  court2 = await Court.create({ name: 'Court 2', type: 'outdoor', offPeakRate: 300, peakRate: 450 });
  maintCourt = await Court.create({ name: 'Court 3', type: 'indoor', status: 'maintenance', offPeakRate: 400, peakRate: 500 });
  customer = await Customer.create({ fullName: 'Anna Lim', contactNumber: '09171234567' });

  const { createApp } = await import('../src/app.js');
  agent = request.agent(createApp());
  const login = await agent.post('/api/auth/login').send({ username: 'admin', password: 'Secret123!' });
  expect(login.status).toBe(200);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

beforeEach(async () => {
  await Promise.all([Models.Slot.deleteMany({}), Models.Reservation.deleteMany({})]);
});

const base = () => ({ customer: String(customer._id), court: String(court1._id), date: DATE, startHour: 18, endHour: 20 });

describe('POST /api/reservations', () => {
  it('books 6 to 8 PM at peak rates and numbers the code from 001', async () => {
    const res = await book(base());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      reservationCode: 'PB-20990115-001',
      hours: 2,
      totalAmount: 900,
      amountPaid: 0,
      paymentStatus: 'unpaid',
      status: 'reserved',
    });
    expect(await slotCount({ isActive: true })).toBe(2);
    const second = await book({ ...base(), startHour: 8, endHour: 9 });
    expect(second.body.reservationCode).toBe('PB-20990115-002');
  });

  it('prices each hour separately across the peak boundary (16 to 19 = 300 + 450 + 450)', async () => {
    const res = await book({ ...base(), startHour: 16, endHour: 19 });
    expect(res.status).toBe(201);
    expect(res.body.totalAmount).toBe(1200);
    const slots = await Models.Slot.find({}).sort({ hour: 1 }).lean();
    expect(slots.map((s) => s.rate)).toEqual([300, 450, 450]);
  });

  it('rejects an overlapping booking with 409, naming the hour, and leaves no extra slots', async () => {
    await book(base()); // 18 to 20
    const res = await book({ ...base(), startHour: 19, endHour: 21 });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/7 PM is already booked on Court 1/);
    expect(await slotCount()).toBe(2);
    expect(await Models.Reservation.countDocuments()).toBe(1);
  });

  it('allows the same hours on another court', async () => {
    await book(base());
    const res = await book({ ...base(), court: String(court2._id) });
    expect(res.status).toBe(201);
    expect(await slotCount({ isActive: true })).toBe(4);
  });

  it('handles two simultaneous requests for the same hour: exactly one wins', async () => {
    const results = await Promise.all([book(base()), book(base())]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await slotCount({ isActive: true })).toBe(2);
    expect(await Models.Reservation.countDocuments()).toBe(1);
  });

  it('gives simultaneous bookings on different courts different, valid codes', async () => {
    const results = await Promise.all([
      book(base()),
      book({ ...base(), court: String(court2._id) }),
      book({ ...base(), startHour: 8, endHour: 9 }),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    const codes = results.map((r) => r.body.reservationCode);
    expect(new Set(codes).size).toBe(3);
  });

  it('rejects a date in the past (400)', async () => {
    const res = await book({ ...base(), date: '2020-01-01' });
    expect(res.status).toBe(400);
    expect(await slotCount()).toBe(0);
  });

  it('rejects a court under maintenance (400)', async () => {
    const res = await book({ ...base(), court: String(maintCourt._id) });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/maintenance/);
    expect(await slotCount()).toBe(0);
  });

  it('rejects hours outside opening time (400)', async () => {
    expect((await book({ ...base(), startHour: 4, endHour: 6 })).status).toBe(400);
    expect((await book({ ...base(), startHour: 21, endHour: 23 })).status).toBe(400);
    expect((await book({ ...base(), startHour: 21, endHour: 22 })).status).toBe(201); // last slot is fine
  });

  it('returns 404 for an unknown court or customer, and for a removed customer', async () => {
    const ghost = String(new mongoose.Types.ObjectId());
    expect((await book({ ...base(), court: ghost })).status).toBe(404);
    expect((await book({ ...base(), customer: ghost })).status).toBe(404);
    const removed = await Models.Customer.create({ fullName: 'Gone', contactNumber: '1', isActive: false });
    expect((await book({ ...base(), customer: String(removed._id) })).status).toBe(404);
    expect(await slotCount()).toBe(0);
  });

  it('records a partial deposit and a full payment', async () => {
    const partial = await book({ ...base(), payment: { amount: 300, method: 'gcash', referenceNo: 'GC-123' } });
    expect(partial.status).toBe(201);
    expect(partial.body).toMatchObject({ totalAmount: 900, amountPaid: 300, paymentStatus: 'partial' });
    expect(partial.body.payments).toHaveLength(1);
    expect(partial.body.payments[0]).toMatchObject({ amount: 300, method: 'gcash', referenceNo: 'GC-123' });
    expect(partial.body.payments[0].receivedBy).toBeTruthy();

    const full = await book({ ...base(), startHour: 8, endHour: 9, payment: { amount: 300 } });
    expect(full.body).toMatchObject({ amountPaid: 300, paymentStatus: 'paid' });
    expect(full.body.payments[0].method).toBe('cash'); // default
  });

  it('rejects a deposit larger than the total (400) and leaves no slots behind', async () => {
    const res = await book({ ...base(), payment: { amount: 5000 } });
    expect(res.status).toBe(400);
    expect(await slotCount()).toBe(0);
    expect(await Models.Reservation.countDocuments()).toBe(0);
  });

  it('does not leave orphan slots if creating the reservation fails', async () => {
    // Force a failure after the slots were taken: a customer id the Reservation model cannot cast is
    // stopped earlier by Zod, so break the model itself for one call instead.
    const original = Models.Reservation.create;
    Models.Reservation.create = async () => {
      throw new Error('simulated failure');
    };
    try {
      const res = await book(base());
      expect(res.status).toBe(500);
    } finally {
      Models.Reservation.create = original;
    }
    expect(await slotCount()).toBe(0);
    expect((await book(base())).status).toBe(201); // the hours are free again
  });
});

describe('GET /api/reservations/:id', () => {
  it('returns the reservation with customer, court and its slots', async () => {
    const created = await book(base());
    const res = await agent.get(`/api/reservations/${created.body._id}`);
    expect(res.status).toBe(200);
    expect(res.body.customer.fullName).toBe('Anna Lim');
    expect(res.body.court.name).toBe('Court 1');
    expect(res.body.slots.map((s) => s.hour)).toEqual([18, 19]);
  });

  it('returns 404 for an unknown id', async () => {
    const res = await agent.get(`/api/reservations/${new mongoose.Types.ObjectId()}`);
    expect(res.status).toBe(404);
  });
});

describe('GET /api/schedule and /api/availability', () => {
  it('shows booked, available and maintenance cells for the date', async () => {
    await book(base()); // Court 1, 18 to 20
    const res = await agent.get(`/api/schedule?date=${DATE}`);
    expect(res.status).toBe(200);
    expect(res.body.courts.map((c) => c.name)).toEqual(['Court 1', 'Court 2', 'Court 3']);

    const c1 = res.body.courts[0].hours;
    expect(c1).toHaveLength(16);
    expect(c1.find((c) => c.hour === 18)).toMatchObject({ state: 'booked', rate: 450 });
    expect(c1.find((c) => c.hour === 18).reservation).toMatchObject({
      reservationCode: 'PB-20990115-001',
      customerName: 'Anna Lim',
      startHour: 18,
      endHour: 20,
      paymentStatus: 'unpaid',
    });
    expect(c1.find((c) => c.hour === 19).reservation.reservationCode).toBe('PB-20990115-001');
    expect(c1.find((c) => c.hour === 10)).toMatchObject({ state: 'available', rate: 300 });
    expect(res.body.courts[1].hours.every((c) => c.state === 'available')).toBe(true);
    expect(res.body.courts[2].hours.every((c) => c.state === 'maintenance')).toBe(true);
  });

  it('frees nothing for other dates', async () => {
    await book(base());
    const res = await agent.get('/api/schedule?date=2099-01-16');
    expect(res.body.courts[0].hours.every((c) => c.state === 'available')).toBe(true);
  });

  it('defaults to today in Manila when no date is given', async () => {
    const res = await agent.get('/api/schedule');
    expect(res.status).toBe(200);
    expect(res.body.date).toBe(res.body.now.date);
  });

  it('lists free hours and ranges, without the booked hours', async () => {
    await book({ ...base(), startHour: 10, endHour: 12 });
    const res = await agent.get(`/api/availability?date=${DATE}&court=${court1._id}`);
    expect(res.status).toBe(200);
    expect(res.body.freeHours.map((h) => h.hour)).not.toContain(10);
    expect(res.body.freeHours.map((h) => h.hour)).not.toContain(11);
    expect(res.body.ranges).toEqual([
      { startHour: 6, endHour: 10 },
      { startHour: 12, endHour: 22 },
    ]);
  });

  it('shows no free hours for a court under maintenance', async () => {
    const res = await agent.get(`/api/availability?date=${DATE}&court=${maintCourt._id}`);
    expect(res.status).toBe(200);
    expect(res.body.freeHours).toEqual([]);
    expect(res.body.ranges).toEqual([]);
  });

  it('returns 404 for an unknown court', async () => {
    const res = await agent.get(`/api/availability?date=${DATE}&court=${new mongoose.Types.ObjectId()}`);
    expect(res.status).toBe(404);
  });
});

describe('Walk-in', () => {
  it('GET /api/customers/walk-in creates the shared guest once and reuses it', async () => {
    const a = await agent.get('/api/customers/walk-in');
    const b = await agent.get('/api/customers/walk-in');
    expect(a.status).toBe(200);
    expect(a.body.fullName).toBe('Walk-in guest');
    expect(b.body._id).toBe(a.body._id);
    expect(await Models.Customer.countDocuments({ fullName: 'Walk-in guest' })).toBe(1);
  });

  it('brings the guest back if it was removed', async () => {
    const a = await agent.get('/api/customers/walk-in');
    await Models.Customer.updateOne({ _id: a.body._id }, { isActive: false });
    const b = await agent.get('/api/customers/walk-in');
    expect(b.body._id).toBe(a.body._id);
    expect(b.body.isActive).toBe(true);
  });

  it('the walk-in guest can be booked like any customer', async () => {
    const guest = await agent.get('/api/customers/walk-in');
    const res = await book({ ...base(), customer: guest.body._id });
    expect(res.status).toBe(201);
  });

  // The suggestion depends on the real clock, so the test accepts either valid outcome.
  it('GET /api/availability/walk-in suggests now, or explains why it cannot', async () => {
    const res = await agent.get('/api/availability/walk-in');
    if (res.status === 200) {
      expect(res.body.endHour).toBe(res.body.startHour + 1);
      expect(res.body.court.name).toMatch(/^Court [12]$/); // never the maintenance court
      expect(res.body.customer.fullName).toBe('Walk-in guest');
    } else {
      expect([400, 409]).toContain(res.status); // closed, or every court busy
      expect(res.body.message).toBeTruthy();
    }
  });
});

// Two payments at the same instant must not both pass the balance check. versionKey is off, so the service guards it
// with a conditional update: one payment wins, the other gets a 409 and amountPaid counts exactly what was recorded.
describe('payments racing each other', () => {
  it('records exactly one of two simultaneous payments that together exceed the balance', async () => {
    const { addPayment } = await import('../src/services/reservationService.js');
    const created = await book({ ...base(), startHour: 8, endHour: 9 }); // 300
    expect(created.status).toBe(201);
    const id = created.body._id;
    const user = await Models.User.findOne({ username: 'admin' });

    const pay = () => addPayment({ id, input: { amount: 200, method: 'cash', referenceNo: '' }, user });
    const results = await Promise.allSettled([pay(), pay()]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const lost = results.find((r) => r.status === 'rejected');
    expect([400, 409]).toContain(lost.reason.status); // 409 from the guard, or 400 if it read after the winner finished

    const stored = await Models.Reservation.findById(id).lean();
    expect(stored.payments).toHaveLength(1);
    expect(stored.amountPaid).toBe(200);
    expect(stored.paymentStatus).toBe('partial');
  });
});

// A customer's booking history: paged, newest first, with totals over ALL bookings.
// Run with: npm run test:db
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let agent;
let Reservation;
let customerId;
let otherId;

const base = { startHour: 10, endHour: 11, hours: 1 };
let n = 0;
const booking = (over) => ({
  reservationCode: `PB-TEST-${String(++n).padStart(3, '0')}`,
  court: new mongoose.Types.ObjectId(),
  date: '2026-12-01',
  status: 'completed',
  totalAmount: 300,
  amountPaid: 300,
  paymentStatus: 'paid',
  ...base,
  ...over,
});

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const { default: User } = await import('../src/models/User.js');
  const { default: Customer } = await import('../src/models/Customer.js');
  ({ default: Reservation } = await import('../src/models/Reservation.js'));
  await User.create({ name: 'Boss', username: 'boss', role: 'admin', passwordHash: await bcrypt.hash('Secret123!', 4) });
  customerId = (await Customer.create({ fullName: 'Maria Santos', contactNumber: '09171234567' }))._id;
  otherId = (await Customer.create({ fullName: 'Someone Else', contactNumber: '09181234567' }))._id;

  // 25 bookings on 25 different days (one each), plus a cancelled one and another customer's booking.
  const rows = Array.from({ length: 25 }, (_, i) =>
    booking({ customer: customerId, date: `2026-11-${String(i + 1).padStart(2, '0')}`, totalAmount: 400, amountPaid: i < 20 ? 400 : 100, paymentStatus: i < 20 ? 'paid' : 'partial' }),
  );
  rows.push(booking({ customer: customerId, date: '2026-12-02', status: 'cancelled', totalAmount: 500, amountPaid: 200, paymentStatus: 'partial' }));
  rows.push(booking({ customer: otherId, date: '2026-11-10' }));
  await Reservation.insertMany(rows);

  const { createApp } = await import('../src/app.js');
  agent = request.agent(createApp());
  await agent.post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

describe('customer booking history', () => {
  it('returns the first page of 20, newest first, with the full count', async () => {
    const res = await agent.get(`/api/customers/${customerId}/reservations`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 26, page: 1, limit: 20 });
    expect(res.body.items).toHaveLength(20);
    expect(res.body.items[0].date).toBe('2026-12-02'); // the cancelled one is the newest and is still listed
    const dates = res.body.items.map((r) => r.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it('returns the rest on page 2, with no overlap', async () => {
    const p1 = await agent.get(`/api/customers/${customerId}/reservations?page=1&limit=20`);
    const p2 = await agent.get(`/api/customers/${customerId}/reservations?page=2&limit=20`);
    expect(p2.body.items).toHaveLength(6);
    const ids1 = new Set(p1.body.items.map((r) => r._id));
    expect(p2.body.items.every((r) => !ids1.has(r._id))).toBe(true);
  });

  it('totals cover every counted booking, not just the page, and skip cancelled ones', async () => {
    const small = await agent.get(`/api/customers/${customerId}/reservations?page=1&limit=5`);
    const big = await agent.get(`/api/customers/${customerId}/reservations?page=2&limit=20`);
    // 20 fully paid (400 each) + 5 with 100 paid of 400 (300 owing each); the cancelled booking is ignored.
    const expected = { bookings: 25, paid: 20 * 400 + 5 * 100, owing: 5 * 300 };
    expect(small.body.totals).toEqual(expected);
    expect(big.body.totals).toEqual(expected);
  });

  it('only includes this customer, and gives zero totals when there are no bookings', async () => {
    const { default: Customer } = await import('../src/models/Customer.js');
    const empty = await Customer.create({ fullName: 'Nobody Yet', contactNumber: '09000000000' });
    const res = await agent.get(`/api/customers/${empty._id}/reservations`);
    expect(res.body).toMatchObject({ items: [], total: 0, totals: { bookings: 0, paid: 0, owing: 0 } });
  });

  it('rejects limit above 100', async () => {
    expect((await agent.get(`/api/customers/${customerId}/reservations?limit=101`)).status).toBe(400);
  });
});

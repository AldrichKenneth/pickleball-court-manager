// The demo week inserted into a real (temporary) MongoDB, then read back through the API.
// Proves the demo data obeys the same rules as real bookings: the unique slot index accepts it, and the
// dashboard and reports agree with the plan. Run with: npm run test:db
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let agent;
let plan;
let today;
let inserted;
const NOW = new Date(); // the real clock: the dashboard and routes use it for "today"

const paid = (p) => p.payments.filter((x) => !x.voidedAt).reduce((s, x) => s + x.amount, 0);
const manilaDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(d);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const load = async (n) => (await import(`../src/models/${n}.js`)).default;
  const [User, Court, Customer, AddonItem, Reservation, Setting, Slot] = await Promise.all(['User', 'Court', 'Customer', 'AddonItem', 'Reservation', 'Setting', 'Slot'].map(load));
  await Promise.all([Slot.init(), Reservation.init()]);
  const { DEMO_ADDONS, DEMO_CUSTOMERS, insertDemoWeek, planDemoWeek } = await import('../src/scripts/demoData.js');
  const { manilaNow } = await import('../src/lib/dates.js');
  today = manilaNow(NOW).date;

  const admin = await User.create({ name: 'Admin', username: 'admin', passwordHash: await bcrypt.hash('Secret123!', 4), role: 'admin' });
  await Court.create([
    { name: 'Court 1', offPeakRate: 300, peakRate: 400 },
    { name: 'Court 2', offPeakRate: 300, peakRate: 400 },
    { name: 'Court 3', type: 'indoor', offPeakRate: 400, peakRate: 500 },
  ]);
  await Customer.create(DEMO_CUSTOMERS);
  await AddonItem.create(DEMO_ADDONS);
  const settings = await Setting.getMain();
  const [courts, customers, addons] = await Promise.all([Court.find().lean(), Customer.find().lean(), AddonItem.find().lean()]);
  plan = planDemoWeek({ now: NOW, courts, customers, addons, settings });
  inserted = await insertDemoWeek({ plan, models: { Reservation, Slot }, createdBy: admin._id });

  const { createApp } = await import('../src/app.js');
  agent = request.agent(createApp());
  expect((await agent.post('/api/auth/login').send({ username: 'admin', password: 'Secret123!' })).status).toBe(200);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

const get = async (url) => {
  const res = await agent.get(url);
  expect(res.status, url).toBe(200);
  return res.body;
};

describe('demo week in the database', () => {
  it('inserted every reservation', async () => {
    expect(inserted).toBe(plan.length);
    const list = await get('/api/reservations?limit=100');
    expect(list.total).toBe(plan.length);
  });
  it('stored money matches the plan: total, paid and payment status', async () => {
    const list = await get('/api/reservations?limit=100');
    for (const r of list.items) {
      const p = plan.find((x) => x.reservationCode === r.reservationCode);
      expect(r.totalAmount, r.reservationCode).toBe(p.totalAmount);
      expect(r.amountPaid, r.reservationCode).toBe(paid(p));
      expect(r.paymentStatus).toBe(paid(p) >= p.totalAmount ? 'paid' : paid(p) > 0 ? 'partial' : 'unpaid');
    }
  });
  it('the schedule shows exactly the active hours for each day', async () => {
    for (const date of [...new Set(plan.map((p) => p.date))]) {
      const day = await get(`/api/schedule?date=${date}`);
      const booked = day.courts.flatMap((c) => c.hours).filter((h) => h.state === 'booked').length;
      expect(booked, date).toBe(plan.filter((p) => p.date === date && p.status !== 'cancelled').reduce((s, p) => s + p.hours, 0));
    }
  });
  it('revenue over the whole week equals the plan\'s non-voided payments (by Manila day)', async () => {
    const from = plan.map((p) => p.date).sort()[0];
    const r = await get(`/api/reports/revenue?from=${addDay(from, -2)}&to=${today}`);
    const expected = plan.flatMap((p) => p.payments).filter((x) => !x.voidedAt && manilaDay(x.paidAt) >= addDay(from, -2) && manilaDay(x.paidAt) <= today);
    expect(r.total).toBe(expected.reduce((s, x) => s + x.amount, 0));
    expect(r.paymentCount).toBe(expected.length);
  });
  it('unpaid and refunds due agree with the plan', async () => {
    const u = await get(`/api/reports/unpaid?date=${today}&limit=500`);
    const owing = plan.filter((p) => p.status !== 'cancelled' && paid(p) < p.totalAmount);
    expect(u.count).toBe(owing.length);
    expect(u.balance).toBe(owing.reduce((s, p) => s + p.totalAmount - paid(p), 0));
    expect(u.overdueCount).toBe(owing.filter((p) => p.date < today).length);
    const refunds = plan.filter((p) => p.status === 'cancelled' && paid(p) > 0);
    expect(u.refundsDue.count).toBe(refunds.length);
    expect(u.refundsDue.amount).toBe(refunds.reduce((s, p) => s + paid(p), 0));
    expect(refunds.length).toBeGreaterThan(0);
  });
  it('utilization counts exactly the active hours', async () => {
    const from = plan.map((p) => p.date).sort()[0];
    const to = plan.map((p) => p.date).sort().at(-1);
    const u = await get(`/api/reports/utilization?from=${from}&to=${to}`);
    expect(u.overall.bookedHours).toBe(plan.filter((p) => p.status !== 'cancelled').reduce((s, p) => s + p.hours, 0));
  });
  it('the dashboard for today agrees with the plan', async () => {
    const s = await get(`/api/dashboard/summary?date=${today}`);
    const todays = plan.filter((p) => p.date === today && p.status !== 'cancelled');
    expect(s.reservationsToday).toEqual({ count: todays.length, hours: todays.reduce((a, p) => a + p.hours, 0), bookedAmount: todays.reduce((a, p) => a + p.totalAmount, 0) });
    expect(s.reservations.map((r) => r.reservationCode).sort()).toEqual(todays.map((p) => p.reservationCode).sort());
  });
  it('seed:demo refuses to add a second copy: the same slots are already taken', async () => {
    const Slot = (await import('../src/models/Slot.js')).default;
    const Reservation = (await import('../src/models/Reservation.js')).default;
    const { insertDemoWeek } = await import('../src/scripts/demoData.js');
    await expect(insertDemoWeek({ plan: plan.filter((p) => p.status !== 'cancelled').slice(0, 1), models: { Reservation, Slot } })).rejects.toThrow();
  });
});

function addDay(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

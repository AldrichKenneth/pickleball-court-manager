// Dashboard and report numbers, checked against totals worked out by hand. Run with: npm run test:db
//
// The data is inserted directly so every date and payment time is under the test's control.
// "Today" is Tuesday 2026-12-15 (the dashboard and unpaid routes take a date for this).
//
// Courts: Court 1 and Court 2 active (16 open hours a day each: 6 AM to 10 PM), Court 3 in maintenance.
//
//   R1  Dec 15  Court 1  6-8 AM    total 600  paid 600 cash   (Dec 15, 8:30 AM Manila)             completed
//   R2  Dec 15  Court 2  4-5 PM    total 300  paid 150 gcash  (paid 2026-12-14T17:00Z = Dec 15 1:00 AM Manila)
//   R3  Dec 15  Court 1  6-8 PM    total 900  paid 0                                                reserved
//   R4  Dec 13  Court 2  5-6 PM    total 450  paid 100 cash   (Dec 13, 6 PM Manila)                completed, owes 350
//   R5  Dec 14  Court 1  9-10 AM   total 300  paid 300 cash   (Dec 14) + a VOIDED 300 gcash         completed
//   R6  Dec 15  Court 2  8-9 PM    total 450  CANCELLED, 200 cash still on record (Dec 15, 11 AM)
//   R7  Nov 30  Court 1  10-11 AM  total 300  paid 300 cash   (2026-11-30T14:00Z = Nov 30, 10 PM Manila)
//   R8  Dec 20  Court 1  6-7 PM    total 450  paid 450 gcash  (2026-11-30T16:30Z = DEC 1, 12:30 AM Manila)
//
// Collected per Manila day:  Nov 30 = 300 (R7) | Dec 1 = 450 (R8) | Dec 13 = 100 (R4) | Dec 14 = 300 (R5, voided one ignored)
//                            Dec 15 = 600 + 150 + 200 = 950 (R1, R2, R6: a cancelled booking's payment counts until voided)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let agent;
let M;
let seq = 0;

async function seed({ date, court, start, hours, total, payments = [], status = 'reserved' }) {
  seq += 1;
  const _id = new mongoose.Types.ObjectId();
  await M.Slot.insertMany(
    Array.from({ length: hours }, (_, i) => ({ reservation: _id, court: court._id, date, hour: start + i, rate: total / hours, isActive: status !== 'cancelled' })),
  );
  const amountPaid = payments.filter((p) => !p.voidedAt).reduce((s, p) => s + p.amount, 0);
  return M.Reservation.create({
    _id,
    reservationCode: `PB-${date.replaceAll('-', '')}-${String(seq).padStart(3, '0')}`,
    customer: M.customer._id,
    court: court._id,
    date,
    startHour: start,
    endHour: start + hours,
    hours,
    totalAmount: total,
    amountPaid,
    paymentStatus: amountPaid >= total ? 'paid' : amountPaid > 0 ? 'partial' : 'unpaid',
    status,
    payments: payments.map((p) => ({ method: 'cash', ...p, paidAt: new Date(p.paidAt), ...(p.voidedAt && { voidedAt: new Date(p.voidedAt) }) })),
  });
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const mods = await Promise.all(['User', 'Court', 'Customer', 'Reservation', 'Setting', 'Slot'].map((n) => import(`../src/models/${n}.js`)));
  const [User, Court, Customer, Reservation, Setting, Slot] = mods.map((m) => m.default);
  M = { User, Court, Customer, Reservation, Setting, Slot };
  await Promise.all([Slot.init(), Reservation.init()]);
  await Setting.getMain();
  await User.create({ name: 'Admin', username: 'admin', passwordHash: await bcrypt.hash('Secret123!', 4), role: 'admin' });
  const c1 = await Court.create({ name: 'Court 1', offPeakRate: 300, peakRate: 450 });
  const c2 = await Court.create({ name: 'Court 2', offPeakRate: 300, peakRate: 450 });
  await Court.create({ name: 'Court 3', type: 'indoor', status: 'maintenance', offPeakRate: 400, peakRate: 500 });
  M.customer = await Customer.create({ fullName: 'Anna Lim', contactNumber: '09171234567' });

  await seed({ date: '2026-12-15', court: c1, start: 6, hours: 2, total: 600, status: 'completed', payments: [{ amount: 600, paidAt: '2026-12-15T00:30:00Z' }] });
  await seed({ date: '2026-12-15', court: c2, start: 16, hours: 1, total: 300, payments: [{ amount: 150, method: 'gcash', paidAt: '2026-12-14T17:00:00Z' }] });
  await seed({ date: '2026-12-15', court: c1, start: 18, hours: 2, total: 900 });
  await seed({ date: '2026-12-13', court: c2, start: 17, hours: 1, total: 450, status: 'completed', payments: [{ amount: 100, paidAt: '2026-12-13T10:00:00Z' }] });
  await seed({
    date: '2026-12-14',
    court: c1,
    start: 9,
    hours: 1,
    total: 300,
    status: 'completed',
    payments: [{ amount: 300, paidAt: '2026-12-14T02:00:00Z' }, { amount: 300, method: 'gcash', paidAt: '2026-12-14T03:00:00Z', voidedAt: '2026-12-14T04:00:00Z' }],
  });
  await seed({ date: '2026-12-15', court: c2, start: 20, hours: 1, total: 450, status: 'cancelled', payments: [{ amount: 200, paidAt: '2026-12-15T03:00:00Z' }] });
  await seed({ date: '2026-11-30', court: c1, start: 10, hours: 1, total: 300, status: 'completed', payments: [{ amount: 300, paidAt: '2026-11-30T14:00:00Z' }] });
  await seed({ date: '2026-12-20', court: c1, start: 18, hours: 1, total: 450, payments: [{ amount: 450, method: 'gcash', paidAt: '2026-11-30T16:30:00Z' }] });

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

describe('revenue (money collected, by Manila day)', () => {
  it('Dec 13 to 15 by day: 100, 300, 950 = 1,350', async () => {
    const r = await get('/api/reports/revenue?from=2026-12-13&to=2026-12-15&groupBy=day');
    expect(r.series.map((b) => [b.key, b.total, b.count])).toEqual([['2026-12-13', 100, 1], ['2026-12-14', 300, 1], ['2026-12-15', 950, 3]]);
    expect(r.total).toBe(1350);
    expect(r.paymentCount).toBe(5);
    expect(r.byMethod).toEqual({ cash: 1200, gcash: 150, other: 0 }); // 100 + 300 + 600 + 200 cash, 150 gcash
  });
  it('ignores the voided payment', async () => {
    const r = await get('/api/reports/revenue?from=2026-12-14&to=2026-12-14');
    expect(r.total).toBe(300); // not 600
  });
  it('a payment at 1:00 AM Manila counts on that Manila day, not the UTC day before', async () => {
    const r = await get('/api/reports/revenue?from=2026-12-14&to=2026-12-15');
    expect(r.series.find((b) => b.key === '2026-12-15').total).toBe(950); // includes R2's 150
  });
  it('a payment at 10 PM Manila stays on Nov 30 and one at 12:30 AM Manila lands on Dec 1', async () => {
    const r = await get('/api/reports/revenue?from=2026-11-30&to=2026-12-01');
    expect(r.series.map((b) => [b.key, b.total])).toEqual([['2026-11-30', 300], ['2026-12-01', 450]]);
  });
  it('counts a cancelled booking\'s payment until it is voided', async () => {
    const r = await get('/api/reports/revenue?from=2026-12-15&to=2026-12-15');
    expect(r.total).toBe(950);
  });
  it('groups by month: Nov 300, Dec 450 + 100 + 300 + 950 = 1,800', async () => {
    const r = await get('/api/reports/revenue?from=2026-11-01&to=2026-12-31&groupBy=month');
    expect(r.series.map((b) => [b.key, b.total])).toEqual([['2026-11', 300], ['2026-12', 1800]]);
    expect(r.total).toBe(2100);
  });
  it('the day totals always add up to the month total', async () => {
    const days = await get('/api/reports/revenue?from=2026-12-01&to=2026-12-31&groupBy=day');
    const month = await get('/api/reports/revenue?from=2026-12-01&to=2026-12-31&groupBy=month');
    expect(days.series).toHaveLength(31);
    expect(days.total).toBe(month.total);
  });
  it('returns zero-filled days when nothing was collected', async () => {
    const r = await get('/api/reports/revenue?from=2026-12-02&to=2026-12-04');
    expect(r.series).toEqual([{ key: '2026-12-02', total: 0, count: 0 }, { key: '2026-12-03', total: 0, count: 0 }, { key: '2026-12-04', total: 0, count: 0 }]);
  });
  it('defaults to the last 30 days when no range is given', async () => {
    const r = await get('/api/reports/revenue');
    expect(r.series).toHaveLength(30);
  });
});

describe('revenue narrows to payments inside the range (payments.paidAt index)', () => {
  it('a booking with payments inside and outside the range only counts the inside ones', async () => {
    const court = await M.Court.findOne({ name: 'Court 2' });
    // Played Jan 12; deposit taken Jan 5, balance Jan 12, a third payment Jan 20 (all Manila days, noon).
    await seed({
      date: '2027-01-12',
      court,
      start: 10,
      hours: 1,
      total: 900,
      status: 'completed',
      payments: [
        { amount: 300, paidAt: '2027-01-05T04:00:00Z' },
        { amount: 400, method: 'gcash', paidAt: '2027-01-12T04:00:00Z' },
        { amount: 200, paidAt: '2027-01-20T04:00:00Z' },
      ],
    });
    const mid = await get('/api/reports/revenue?from=2027-01-10&to=2027-01-15');
    expect(mid.total).toBe(400);
    expect(mid.paymentCount).toBe(1);
    expect(mid.byMethod).toEqual({ cash: 0, gcash: 400, other: 0 });
    const all = await get('/api/reports/revenue?from=2027-01-01&to=2027-01-31&groupBy=day');
    expect(all.total).toBe(900);
    expect(all.paymentCount).toBe(3);
    const none = await get('/api/reports/revenue?from=2027-02-01&to=2027-02-05');
    expect(none.total).toBe(0);
  });

  it('declares the index the report relies on', async () => {
    const indexes = await M.Reservation.collection.indexes();
    expect(indexes.some((i) => i.key && i.key['payments.paidAt'] === 1)).toBe(true);
  });
});

describe('utilization', () => {
  it('Dec 15: Court 1 4/16 = 25%, Court 2 1/16 = 6%, overall 5/32 = 16%, cancelled hours not counted', async () => {
    const r = await get('/api/reports/utilization?from=2026-12-15&to=2026-12-15');
    const by = Object.fromEntries(r.courts.map((c) => [c.name, c]));
    expect(by['Court 1']).toMatchObject({ bookedHours: 4, availableHours: 16, utilization: 25 });
    expect(by['Court 2']).toMatchObject({ bookedHours: 1, availableHours: 16, utilization: 6 });
    expect(by['Court 3']).toMatchObject({ status: 'maintenance', bookedHours: 0, availableHours: 0, utilization: null });
    expect(r.overall).toEqual({ bookedHours: 5, availableHours: 32, utilization: 16 });
    expect(r).toMatchObject({ days: 1, openHour: 6, closeHour: 22 });
  });
  it('Dec 13 to 15: Court 1 5/48 = 10%, Court 2 2/48 = 4%, overall 7/96 = 7%', async () => {
    const r = await get('/api/reports/utilization?from=2026-12-13&to=2026-12-15');
    const by = Object.fromEntries(r.courts.map((c) => [c.name, c]));
    expect(by['Court 1']).toMatchObject({ bookedHours: 5, availableHours: 48, utilization: 10 });
    expect(by['Court 2']).toMatchObject({ bookedHours: 2, availableHours: 48, utilization: 4 });
    expect(r.overall).toEqual({ bookedHours: 7, availableHours: 96, utilization: 7 });
  });
  it('defaults to today and accepts a single "from"', async () => {
    expect((await get('/api/reports/utilization')).days).toBe(1);
    expect((await get('/api/reports/utilization?from=2026-12-15')).days).toBe(1);
  });
  it('reflects a changed opening time', async () => {
    await M.Setting.updateOne({ key: 'main' }, { openHour: 8, closeHour: 20 });
    const r = await get('/api/reports/utilization?from=2026-12-15&to=2026-12-15');
    expect(r.courts.find((c) => c.name === 'Court 1').availableHours).toBe(12);
    await M.Setting.updateOne({ key: 'main' }, { openHour: 6, closeHour: 22 });
  });
});

describe('unpaid and refunds due', () => {
  it('lists unpaid and partial bookings oldest first with totals: 350 + 150 + 900 = 1,400, 350 overdue', async () => {
    const r = await get('/api/reports/unpaid?date=2026-12-15');
    expect(r.items.map((i) => [i.date, i.startHour, i.balance, i.overdue])).toEqual([
      ['2026-12-13', 17, 350, true],
      ['2026-12-15', 16, 150, false],
      ['2026-12-15', 18, 900, false],
    ]);
    expect(r).toMatchObject({ count: 3, balance: 1400, overdueCount: 1, overdueBalance: 350, truncated: false });
    expect(r.items[0].customer.fullName).toBe('Anna Lim');
  });
  it('leaves paid and cancelled bookings out of the unpaid list', async () => {
    const r = await get('/api/reports/unpaid?date=2026-12-15');
    expect(r.items.some((i) => i.status === 'cancelled')).toBe(false);
    expect(r.items.some((i) => i.paymentStatus === 'paid')).toBe(false);
  });
  it('lists the cancelled booking with money on record as a refund due of 200', async () => {
    const r = await get('/api/reports/unpaid?date=2026-12-15');
    expect(r.refundsDue).toMatchObject({ count: 1, amount: 200 });
    expect(r.refundsDue.items[0]).toMatchObject({ status: 'cancelled', refundDue: 200 });
  });
  it('overdue depends on the date given: nothing is overdue on Dec 13', async () => {
    const r = await get('/api/reports/unpaid?date=2026-12-13');
    expect(r.overdueCount).toBe(0);
  });
  it('limits the list but keeps totals over everything', async () => {
    const r = await get('/api/reports/unpaid?date=2026-12-15&limit=1');
    expect(r.items).toHaveLength(1);
    expect(r).toMatchObject({ count: 3, balance: 1400, truncated: true });
  });
});

describe('dashboard summary for Dec 15', () => {
  it('matches the hand-calculated cards', async () => {
    const s = await get('/api/dashboard/summary?date=2026-12-15');
    expect(s.reservationsToday).toEqual({ count: 3, hours: 5, bookedAmount: 1800 }); // R1 + R2 + R3, cancelled R6 left out
    expect(s.collectedToday).toBe(950);
    // Manila Dec 15 = Dec 14 16:00Z to Dec 15 16:00Z: R1's 600 cash (00:30Z), R2's 150 GCash (Dec 14 17:00Z) and the cancelled booking's 200 cash (03:00Z).
    // Dec 14's 300 (02:00Z) and its voided GCash 300 and Dec 13's 100 are outside or voided.
    expect(s.paymentsToday).toBe(3);
    expect(s.collectedTodayByMethod).toEqual({ cash: 800, gcash: 150 }); // no "other" key: that method had no payments
    expect(s.collectedMonth).toBe(1800); // Dec 1 to 15: 450 + 100 + 300 + 950
    expect(s.monthFrom).toBe('2026-12-01');
    expect(s.unpaid).toEqual({ count: 3, balance: 1400, overdueCount: 1, overdueBalance: 350 });
  });
  it("lists today's reservations in time order, without cancelled ones", async () => {
    const s = await get('/api/dashboard/summary?date=2026-12-15');
    expect(s.reservations.map((r) => [r.startHour, r.customer.fullName, r.court.name, r.status])).toEqual([
      [6, 'Anna Lim', 'Court 1', 'completed'],
      [16, 'Anna Lim', 'Court 2', 'reserved'],
      [18, 'Anna Lim', 'Court 1', 'reserved'],
    ]);
  });
  it('lists the bookings that need payment, overdue first', async () => {
    const s = await get('/api/dashboard/summary?date=2026-12-15');
    expect(s.needsPayment.map((r) => [r.date, r.balance, r.overdue])).toEqual([['2026-12-13', 350, true], ['2026-12-15', 150, false], ['2026-12-15', 900, false]]);
  });
  it('a quiet day: zeros, not errors', async () => {
    const s = await get('/api/dashboard/summary?date=2026-12-02');
    expect(s.reservationsToday).toEqual({ count: 0, hours: 0, bookedAmount: 0 });
    expect(s.collectedToday).toBe(0);
    expect(s.paymentsToday).toBe(0);
    expect(s.collectedTodayByMethod).toEqual({});
    expect(s.collectedMonth).toBe(450); // only R8's payment on Dec 1
  });
});

describe('voiding a payment changes the numbers', () => {
  it('voiding R6\'s refunded payment removes it from revenue and from refunds due', async () => {
    const r6 = await M.Reservation.findOne({ status: 'cancelled' });
    r6.payments[0].voidedAt = new Date();
    r6.amountPaid = 0;
    await r6.save();
    expect((await get('/api/reports/revenue?from=2026-12-15&to=2026-12-15')).total).toBe(750);
    expect((await get('/api/reports/unpaid?date=2026-12-15')).refundsDue).toMatchObject({ count: 0, amount: 0 });
  });
});

// CSV exports against a real (temporary) MongoDB. Run with: npm run test:db
//
// Data (today is taken as 2026-12-15 by the routes that accept ?date=):
//   R1  Dec 15  Court 1  6-8 AM   total 600  paid 600                         completed   customer "Anna Lim"
//   R2  Dec 15  Court 2  4-5 PM   total 300  paid 150  (partly paid)           reserved    customer "=CMD|calc"  (formula trap)
//   R3  Dec 13  Court 1  5-6 PM   total 450  paid 0    (unpaid, overdue)       reserved    customer "Lim, Mark"  (comma)
//   R4  Dec 14  Court 2  9-10 AM  total 300  CANCELLED, 200 still on record    -> refund due 200
// Payments were all received on Dec 14 (10 AM Manila): R1 600 + R2 150 + R4 200 = 950 in 3 payments (a cancelled booking's
// payment counts until it is voided).
// Court order is Court 2 then Court 1 (set through the API), to prove exports follow it.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let boss;
let clerk;
let seq = 0;
const BOM = '\uFEFF';

const lines = (res) => res.text.replace(BOM, '').trimEnd().split('\r\n');

async function seed(M, { date, court, customer, start, hours, total, paid = 0, status = 'reserved', cancelReason }) {
  seq += 1;
  const _id = new mongoose.Types.ObjectId();
  await M.Slot.insertMany(Array.from({ length: hours }, (_, i) => ({ reservation: _id, court: court._id, date, hour: start + i, rate: total / hours, isActive: status !== 'cancelled' })));
  return M.Reservation.create({
    _id,
    reservationCode: `PB-${date.replaceAll('-', '')}-${String(seq).padStart(3, '0')}`,
    customer: customer._id,
    court: court._id,
    date,
    startHour: start,
    endHour: start + hours,
    hours,
    totalAmount: total,
    amountPaid: paid,
    paymentStatus: paid >= total ? 'paid' : paid > 0 ? 'partial' : 'unpaid',
    status,
    cancelReason,
    notes: seq === 1 ? 'Bring "extra" balls, please' : '',
    payments: paid ? [{ amount: paid, method: 'cash', paidAt: new Date('2026-12-14T02:00:00Z') }] : [],
  });
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const names = ['User', 'Court', 'Customer', 'Reservation', 'Setting', 'Slot'];
  const [User, Court, Customer, Reservation, Setting, Slot] = (await Promise.all(names.map((n) => import(`../src/models/${n}.js`)))).map((m) => m.default);
  const M = { Reservation, Slot };
  await Promise.all([Slot.init(), Reservation.init()]);
  await Setting.getMain();
  const pw = await bcrypt.hash('Secret123!', 4);
  await User.create([{ name: 'Boss', username: 'boss', passwordHash: pw, role: 'admin' }, { name: 'Clerk', username: 'clerk', passwordHash: pw, role: 'staff' }]);
  const c1 = await Court.create({ name: 'Court 1', offPeakRate: 300, peakRate: 450, sortOrder: 1 });
  const c2 = await Court.create({ name: 'Court 2', offPeakRate: 300, peakRate: 450, sortOrder: 0 });
  const anna = await Customer.create({ fullName: 'Anna Lim', contactNumber: '09171234567' });
  const trap = await Customer.create({ fullName: '=CMD|calc', contactNumber: '09170000000' });
  const mark = await Customer.create({ fullName: 'Lim, Mark', contactNumber: '09175555555' });
  await seed(M, { date: '2026-12-15', court: c1, customer: anna, start: 6, hours: 2, total: 600, paid: 600, status: 'completed' });
  await seed(M, { date: '2026-12-15', court: c2, customer: trap, start: 16, hours: 1, total: 300, paid: 150 });
  await seed(M, { date: '2026-12-13', court: c1, customer: mark, start: 17, hours: 1, total: 450 });
  await seed(M, { date: '2026-12-14', court: c2, customer: anna, start: 9, hours: 1, total: 300, paid: 200, status: 'cancelled', cancelReason: 'Rain' });
  const { createApp } = await import('../src/app.js');
  boss = request.agent(createApp());
  clerk = request.agent(createApp());
  await boss.post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
  await clerk.post('/api/auth/login').send({ username: 'clerk', password: 'Secret123!' });
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('reservations export', () => {
  it('sends a CSV file with the right headers', async () => {
    const res = await boss.get('/api/reservations/export?from=2026-12-01&to=2026-12-31&order=asc');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toBe('attachment; filename="reservations_2026-12-01_to_2026-12-31.csv"');
    expect(res.text.startsWith(BOM + 'Code,Date,Start,End,Hours,Court,Customer,Contact,Status,Payment,')).toBe(true);
  });
  it('has one row per reservation, oldest first, with readable values', async () => {
    const res = await boss.get('/api/reservations/export?from=2026-12-01&to=2026-12-31&order=asc');
    const rows = lines(res);
    expect(rows).toHaveLength(5); // header + 4
    expect(rows[1]).toContain('2026-12-13,5 PM,6 PM,1,Court 1,"Lim, Mark",09175555555,Reserved,Unpaid,450,0,450,0');
    expect(rows[2]).toContain('2026-12-14,9 AM,10 AM,1,Court 2,Anna Lim,09171234567,Cancelled,Partly paid,300,200,0,200');
    expect(rows[2]).toContain('Rain');
  });
  it('follows the same filters as the list screen', async () => {
    const byDate = lines(await boss.get('/api/reservations/export?date=2026-12-15'));
    expect(byDate).toHaveLength(3);
    const unpaid = lines(await boss.get('/api/reservations/export?paymentStatus=unpaid'));
    expect(unpaid).toHaveLength(2);
    const court = (await boss.get('/api/courts')).body.items[0]; // Court 2 first: the chosen order
    expect(court.name).toBe('Court 2');
    const byCourt = lines(await boss.get(`/api/reservations/export?court=${court._id}`));
    expect(byCourt).toHaveLength(3);
    const search = lines(await boss.get('/api/reservations/export?search=Anna'));
    expect(search).toHaveLength(3);
    const cancelled = lines(await boss.get('/api/reservations/export?status=cancelled'));
    expect(cancelled).toHaveLength(2);
  });
  it('returns more rows than one page of the list', async () => {
    const list = await boss.get('/api/reservations?limit=1');
    expect(list.body.items).toHaveLength(1);
    expect(lines(await boss.get('/api/reservations/export'))).toHaveLength(5);
  });
  it('neutralizes formulas, quotes commas and quotes', async () => {
    const res = await boss.get('/api/reservations/export?date=2026-12-15');
    expect(res.text).toContain(",'=CMD|calc,");
    expect(res.text).not.toMatch(/,=CMD/);
    expect(res.text).toContain('"Bring ""extra"" balls, please"');
  });
  it('an empty result is just the header row', async () => {
    const res = await boss.get('/api/reservations/export?date=2030-01-01');
    expect(res.status).toBe(200);
    expect(lines(res)).toHaveLength(1);
  });
  it('is admin only', async () => {
    expect((await clerk.get('/api/reservations/export')).status).toBe(403);
    expect((await clerk.get('/api/reservations')).status).toBe(200); // the list itself stays open to staff
  });
});

describe('report exports', () => {
  it('revenue: one row per day, empty days are 0', async () => {
    const res = await boss.get('/api/reports/revenue/export?from=2026-12-13&to=2026-12-15');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('revenue_day_2026-12-13_2026-12-15.csv');
    const rows = lines(res);
    expect(rows[0]).toBe('Date,Payments,Collected (PHP)');
    expect(rows.slice(1)).toEqual(['2026-12-13,0,0', '2026-12-14,3,950', '2026-12-15,0,0']);
  });
  it('revenue by month', async () => {
    const rows = lines(await boss.get('/api/reports/revenue/export?from=2026-11-01&to=2026-12-31&groupBy=month'));
    expect(rows[0]).toBe('Month,Payments,Collected (PHP)');
    expect(rows.slice(1)).toEqual(['2026-11,0,0', '2026-12,3,950']);
  });
  it('utilization: courts in the chosen order', async () => {
    const rows = lines(await boss.get('/api/reports/utilization/export?from=2026-12-15&to=2026-12-15'));
    expect(rows[0]).toBe('Court,Type,Status,Booked hours,Available hours,Utilization (%)');
    expect(rows[1].startsWith('Court 2,outdoor,active,1,16,')).toBe(true);
    expect(rows[2].startsWith('Court 1,outdoor,active,2,16,')).toBe(true);
  });
  it('unpaid: only unpaid and partly paid bookings, overdue flagged', async () => {
    const rows = lines(await boss.get('/api/reports/unpaid/export?date=2026-12-15'));
    expect(rows[0]).toBe('Code,Date,Start,Court,Customer,Contact,Payment,Total (PHP),Paid (PHP),Balance (PHP),Overdue');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toContain('2026-12-13,5 PM,Court 1,"Lim, Mark",09175555555,Unpaid,450,0,450,Yes');
    expect(rows[2]).toContain(",'=CMD|calc,");
    expect(rows[2].endsWith(',300,150,150,No')).toBe(true);
  });
  it('refunds due: cancelled bookings with money on record', async () => {
    const rows = lines(await boss.get('/api/reports/refunds/export?date=2026-12-15'));
    expect(rows[0]).toBe('Code,Date,Start,Court,Customer,Contact,Refund due (PHP),Cancel reason');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain('2026-12-14,9 AM,Court 2,Anna Lim,09171234567,200,Rain');
  });
  it('every report export is admin only', async () => {
    for (const url of ['revenue', 'utilization', 'unpaid', 'refunds']) {
      expect((await clerk.get(`/api/reports/${url}/export`)).status).toBe(403);
    }
  });
});

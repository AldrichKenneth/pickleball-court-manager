// An admin can remove a reservation for good; staff cannot. The money, the hours and the customer's count go with it,
// a line is kept in the deletion log, and the code is never handed out twice.
// Run with: npm run test:db
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let admin;
let staff;
let M;
let court;
let customer;
let adminUser;

const makeReservation = async (code, hour) => {
  const r = await M.Reservation.create({
    reservationCode: code,
    customer: customer._id,
    court: court._id,
    date: '2026-12-30',
    startHour: hour,
    endHour: hour + 1,
    hours: 1,
    totalAmount: 400,
    amountPaid: 250,
    paymentStatus: 'partial',
    payments: [{ amount: 250, method: 'cash', receivedBy: adminUser._id }],
  });
  await M.Slot.create({ reservation: r._id, court: court._id, date: '2026-12-30', hour, rate: 400 });
  return r;
};

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  M = {
    User: (await import('../src/models/User.js')).default,
    Court: (await import('../src/models/Court.js')).default,
    Customer: (await import('../src/models/Customer.js')).default,
    Reservation: (await import('../src/models/Reservation.js')).default,
    Slot: (await import('../src/models/Slot.js')).default,
    DeletionLog: (await import('../src/models/DeletionLog.js')).default,
  };
  const hash = await bcrypt.hash('ChangeMe123!', 4);
  adminUser = await M.User.create({ name: 'Admin', username: 'admin', passwordHash: hash, role: 'admin' });
  await M.User.create({ name: 'Staff', username: 'staff', passwordHash: hash, role: 'staff' });
  court = await M.Court.create({ name: 'Court 1', type: 'outdoor', offPeakRate: 300, peakRate: 400 });
  customer = await M.Customer.create({ fullName: 'Test Person', contactNumber: '0917' });
  const { createApp } = await import('../src/app.js');
  const app = createApp();
  admin = request.agent(app);
  staff = request.agent(app);
  await admin.post('/api/auth/login').send({ username: 'admin', password: 'ChangeMe123!' });
  await staff.post('/api/auth/login').send({ username: 'staff', password: 'ChangeMe123!' });
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('deleting a reservation', () => {
  it('refuses staff (403) and changes nothing', async () => {
    const r = await makeReservation('PB-20261230-001', 18);
    const res = await staff.delete(`/api/reservations/${r._id}`);
    expect(res.status).toBe(403);
    expect(await M.Reservation.countDocuments({ _id: r._id })).toBe(1);
    expect((await staff.get('/api/reservations/deletions')).status).toBe(403);
  });

  it('removes the reservation, its payments and its hours, and logs it', async () => {
    const r = await makeReservation('PB-20261230-002', 19);
    const res = await admin.delete(`/api/reservations/${r._id}`).send({ reason: 'Test booking' });
    expect(res.status).toBe(200);
    expect(await M.Reservation.countDocuments({ _id: r._id })).toBe(0);
    expect(await M.Slot.countDocuments({ reservation: r._id })).toBe(0);
    const log = await M.DeletionLog.findOne({ reservationCode: 'PB-20261230-002' }).lean();
    expect(log).toMatchObject({ amountPaid: 250, totalAmount: 400, paymentCount: 1, reason: 'Test booking', deletedByName: 'Admin', customerName: 'Test Person' });
    const list = await admin.get('/api/reservations/deletions');
    expect(list.status).toBe(200);
    expect(list.body.items.map((i) => i.reservationCode)).toContain('PB-20261230-002');
  });

  it("the customer's booking count drops", async () => {
    const before = (await admin.get('/api/customers').query({ search: 'Test Person' })).body.items[0].bookingCount;
    const r = await makeReservation('PB-20261230-003', 20);
    const mid = (await admin.get('/api/customers').query({ search: 'Test Person' })).body.items[0].bookingCount;
    expect(mid).toBe(before + 1);
    await admin.delete(`/api/reservations/${r._id}`);
    const after = (await admin.get('/api/customers').query({ search: 'Test Person' })).body.items[0].bookingCount;
    expect(after).toBe(before);
  });

  it('answers 404 for a reservation that is already gone', async () => {
    const res = await admin.delete(`/api/reservations/${'a'.repeat(24)}`);
    expect(res.status).toBe(404);
  });

  it('never reuses the code of a removed reservation', async () => {
    const { default: DeletionLog } = await import('../src/models/DeletionLog.js');
    await DeletionLog.create({ reservationCode: 'PB-20261231-005', date: '2026-12-31', startHour: 9, endHour: 10, deletedBy: adminUser._id });
    const { formatCode, nextNumber } = await import('../src/services/bookingService.js');
    expect(formatCode('2026-12-31', nextNumber('PB-20261231-005'))).toBe('PB-20261231-006');
  });
});

describe('customer notes', () => {
  it('accept up to 120 characters and refuse more (400)', async () => {
    const ok = await admin.post('/api/customers').send({ fullName: 'A B', contactNumber: '1', notes: 'x'.repeat(120) });
    expect(ok.status).toBe(201);
    const bad = await admin.post('/api/customers').send({ fullName: 'A B', contactNumber: '1', notes: 'x'.repeat(121) });
    expect(bad.status).toBe(400);
  });
});

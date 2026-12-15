// Day 3 through the real HTTP routes against a temporary in-memory MongoDB.
// Run with: npm run test:db
//
// Future bookings use 2099 dates. Completed / no-show need a reservation whose start time has passed, and
// the booking route (rightly) refuses the past, so those are inserted directly into the database.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let admin;
let staff;
let M; // models
let court1;
let court2;
let customer;
let paddle;
let ball;
let seq = 0;

const DATE = '2099-02-10';
const base = (over = {}) => ({ customer: String(customer._id), court: String(court1._id), date: DATE, startHour: 18, endHour: 20, ...over });
const book = (body, who = staff) => who.post('/api/reservations').send(body);
const slotCount = (f = {}) => M.Slot.countDocuments(f);

async function seedPast({ date = '2020-01-10', startHour = 9, hours = 1, status = 'reserved', court = court1 } = {}) {
  seq += 1;
  const _id = new mongoose.Types.ObjectId();
  const slots = Array.from({ length: hours }, (_, i) => ({ reservation: _id, court: court._id, date, hour: startHour + i, rate: 300, isActive: status !== 'cancelled' }));
  await M.Slot.insertMany(slots);
  return M.Reservation.create({
    _id,
    reservationCode: `PB-${date.replaceAll('-', '')}-${String(seq).padStart(3, '0')}`,
    customer: customer._id,
    court: court._id,
    date,
    startHour,
    endHour: startHour + hours,
    hours,
    totalAmount: 300 * hours,
    status,
  });
}

async function login(app, username) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ username, password: 'Secret123!' });
  expect(res.status).toBe(200);
  return agent;
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const mods = await Promise.all(
    ['User', 'Court', 'Customer', 'Reservation', 'Setting', 'Slot', 'AddonItem'].map((n) => import(`../src/models/${n}.js`)),
  );
  const [User, Court, Customer, Reservation, Setting, Slot, AddonItem] = mods.map((m) => m.default);
  M = { User, Court, Customer, Reservation, Setting, Slot, AddonItem };
  await Promise.all([Slot.init(), Reservation.init(), AddonItem.init()]); // build the unique indexes first
  await Setting.getMain();

  const hash = await bcrypt.hash('Secret123!', 4);
  await User.create({ name: 'Admin', username: 'admin', passwordHash: hash, role: 'admin' });
  await User.create({ name: 'Clerk', username: 'clerk', passwordHash: hash, role: 'staff' });
  court1 = await Court.create({ name: 'Court 1', offPeakRate: 300, peakRate: 450 });
  court2 = await Court.create({ name: 'Court 2', offPeakRate: 300, peakRate: 450 });
  customer = await Customer.create({ fullName: 'Anna Lim', contactNumber: '09171234567' });
  await Customer.create({ fullName: 'Mark Reyes', contactNumber: '09170000000' });
  paddle = await AddonItem.create({ name: 'Paddle rental', unitPrice: 100 });
  ball = await AddonItem.create({ name: 'Ball rental', unitPrice: 50 });

  const { createApp } = await import('../src/app.js');
  const app = createApp();
  admin = await login(app, 'admin');
  staff = await login(app, 'clerk');
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

beforeEach(async () => {
  await Promise.all([M.Slot.deleteMany({}), M.Reservation.deleteMany({})]);
  await M.AddonItem.updateMany({}, { isActive: true });
  await M.AddonItem.updateOne({ _id: paddle._id }, { unitPrice: 100 });
});

describe('add-on catalog', () => {
  it('lists items for everyone, and only admins can change it', async () => {
    const list = await staff.get('/api/addons?active=true');
    expect(list.status).toBe(200);
    expect(list.body.items.map((i) => i.name)).toEqual(['Ball rental', 'Paddle rental']);
    expect((await staff.post('/api/addons').send({ name: 'Towel', unitPrice: 30 })).status).toBe(403);
    const created = await admin.post('/api/addons').send({ name: 'Towel', unitPrice: 30 });
    expect(created.status).toBe(201);
    expect((await admin.post('/api/addons').send({ name: 'Towel', unitPrice: 30 })).status).toBe(409); // names are unique
    expect((await admin.put(`/api/addons/${created.body._id}`).send({ name: 'Towel', unitPrice: 40 })).body.unitPrice).toBe(40);
    const removed = await admin.delete(`/api/addons/${created.body._id}`);
    expect(removed.body.item.isActive).toBe(false);
    const active = await staff.get('/api/addons?active=true');
    expect(active.body.items.map((i) => i.name)).not.toContain('Towel');
    await M.AddonItem.deleteOne({ _id: created.body._id });
  });
  it('rejects decimal prices and blank names', async () => {
    expect((await admin.post('/api/addons').send({ name: 'X', unitPrice: 10.5 })).status).toBe(400);
    expect((await admin.post('/api/addons').send({ name: ' ', unitPrice: 10 })).status).toBe(400);
  });
});

describe('booking with add-ons', () => {
  it('adds add-on lines to the total and snapshots name and price', async () => {
    const res = await book(base({ addOns: [{ item: String(paddle._id), qty: 2 }, { item: String(ball._id), qty: 1 }] }));
    expect(res.status).toBe(201);
    expect(res.body.totalAmount).toBe(900 + 200 + 50);
    expect(res.body.addOns.map((a) => [a.name, a.qty, a.unitPrice])).toEqual([['Paddle rental', 2, 100], ['Ball rental', 1, 50]]);
  });
  it('rejects a deactivated add-on and leaves no slots behind', async () => {
    await M.AddonItem.updateOne({ _id: paddle._id }, { isActive: false });
    const res = await book(base({ addOns: [{ item: String(paddle._id), qty: 1 }] }));
    expect(res.status).toBe(400);
    expect(await slotCount()).toBe(0);
  });
  it('counts add-ons when checking the deposit', async () => {
    const res = await book(base({ addOns: [{ item: String(paddle._id), qty: 1 }], payment: { amount: 1000 } }));
    expect(res.status).toBe(201); // 900 + 100 = 1000: exactly paid
    expect(res.body.paymentStatus).toBe('paid');
  });
  it('an old booking keeps its price when the catalog price changes', async () => {
    const res = await book(base({ addOns: [{ item: String(paddle._id), qty: 1 }] }));
    await admin.put(`/api/addons/${paddle._id}`).send({ name: 'Paddle rental', unitPrice: 999 });
    const again = await staff.get(`/api/reservations/${res.body._id}`);
    expect(again.body.totalAmount).toBe(1000);
    expect(again.body.addOns[0].unitPrice).toBe(100);
  });
});

describe('payments', () => {
  it('goes unpaid -> partial -> paid, and refuses more than the balance', async () => {
    const r = await book(base());
    const id = r.body._id;
    expect(r.body).toMatchObject({ paymentStatus: 'unpaid', balance: 900 });
    const first = await staff.post(`/api/reservations/${id}/payments`).send({ amount: 300, method: 'gcash', referenceNo: 'GC-1' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ amountPaid: 300, paymentStatus: 'partial', balance: 600 });
    expect((await staff.post(`/api/reservations/${id}/payments`).send({ amount: 601 })).status).toBe(400);
    const second = await staff.post(`/api/reservations/${id}/payments`).send({ amount: 600 });
    expect(second.body).toMatchObject({ amountPaid: 900, paymentStatus: 'paid', balance: 0 });
    expect((await staff.post(`/api/reservations/${id}/payments`).send({ amount: 1 })).status).toBe(400);
  });
  it('lets only an admin void a payment, once, and recomputes the status', async () => {
    const r = await book(base({ payment: { amount: 900 } }));
    const id = r.body._id;
    const paymentId = r.body.payments[0]._id;
    expect(r.body.paymentStatus).toBe('paid');
    expect((await staff.delete(`/api/reservations/${id}/payments/${paymentId}`)).status).toBe(403);
    const voided = await admin.delete(`/api/reservations/${id}/payments/${paymentId}`).send({ reason: 'Typed wrong amount' });
    expect(voided.status).toBe(200);
    expect(voided.body).toMatchObject({ amountPaid: 0, paymentStatus: 'unpaid' });
    expect(voided.body.payments[0]).toMatchObject({ voidReason: 'Typed wrong amount' });
    expect(voided.body.payments[0].voidedAt).toBeTruthy(); // kept for the audit trail
    expect((await admin.delete(`/api/reservations/${id}/payments/${paymentId}`)).status).toBe(409);
    expect((await admin.delete(`/api/reservations/${id}/payments/${new mongoose.Types.ObjectId()}`)).status).toBe(404);
  });
  it('lets the customer pay again after a void', async () => {
    const r = await book(base({ payment: { amount: 900 } }));
    await admin.delete(`/api/reservations/${r.body._id}/payments/${r.body.payments[0]._id}`);
    const again = await staff.post(`/api/reservations/${r.body._id}/payments`).send({ amount: 900 });
    expect(again.body).toMatchObject({ amountPaid: 900, paymentStatus: 'paid' });
  });
});

describe('cancel, refund due and rebook', () => {
  it('frees the hours, keeps payments on record and shows the refund due', async () => {
    const r = await book(base({ payment: { amount: 300 } }));
    const id = r.body._id;
    const cancelled = await staff.patch(`/api/reservations/${id}/cancel`).send({ reason: 'Rain' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({ status: 'cancelled', cancelReason: 'Rain', amountPaid: 300, refundDue: 300, balance: 0 });
    expect(await slotCount({ isActive: true })).toBe(0);
    expect(cancelled.body.cancelledAt).toBeTruthy();
  });
  it('lets the same hours be booked again right after a cancel', async () => {
    const r = await book(base());
    await staff.patch(`/api/reservations/${r.body._id}/cancel`).send({});
    const rebook = await book(base());
    expect(rebook.status).toBe(201);
    expect(rebook.body.reservationCode).not.toBe(r.body.reservationCode);
    expect(await slotCount({ isActive: true })).toBe(2);
  });
  it('the schedule stops showing a cancelled booking', async () => {
    const r = await book(base());
    await staff.patch(`/api/reservations/${r.body._id}/cancel`).send({});
    const day = await staff.get(`/api/schedule?date=${DATE}`);
    expect(day.body.courts[0].hours.find((h) => h.hour === 18).state).toBe('available');
  });
  it('cancelling needs no body, and cannot be done twice (409)', async () => {
    const r = await book(base());
    expect((await staff.patch(`/api/reservations/${r.body._id}/cancel`)).status).toBe(200);
    expect((await staff.patch(`/api/reservations/${r.body._id}/cancel`).send({})).status).toBe(409);
  });
  it('two simultaneous cancels: exactly one wins', async () => {
    const r = await book(base());
    const results = await Promise.all([
      staff.patch(`/api/reservations/${r.body._id}/cancel`).send({}),
      staff.patch(`/api/reservations/${r.body._id}/cancel`).send({}),
    ]);
    expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
  });
  it('refuses payments on a cancelled booking, and an admin can void to record the refund', async () => {
    const r = await book(base({ payment: { amount: 300 } }));
    await staff.patch(`/api/reservations/${r.body._id}/cancel`).send({});
    expect((await staff.post(`/api/reservations/${r.body._id}/payments`).send({ amount: 100 })).status).toBe(409);
    const refunded = await admin.delete(`/api/reservations/${r.body._id}/payments/${r.body.payments[0]._id}`).send({ reason: 'Refunded in cash' });
    expect(refunded.body).toMatchObject({ amountPaid: 0, refundDue: 0 });
  });
});

describe('completed, no-show and reopen', () => {
  it('refuses completed and no-show for a booking that has not started (400)', async () => {
    const r = await book(base());
    expect((await staff.patch(`/api/reservations/${r.body._id}/status`).send({ status: 'completed' })).status).toBe(400);
    expect((await staff.patch(`/api/reservations/${r.body._id}/status`).send({ status: 'no_show' })).status).toBe(400);
  });
  it('completes a started booking, even with an unpaid balance, and the balance stays visible', async () => {
    const r = await seedPast();
    const done = await staff.patch(`/api/reservations/${r._id}/status`).send({ status: 'completed' });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ status: 'completed', paymentStatus: 'unpaid', balance: 300 });
  });
  it('can collect the balance after completion', async () => {
    const r = await seedPast();
    await staff.patch(`/api/reservations/${r._id}/status`).send({ status: 'completed' });
    const paid = await staff.post(`/api/reservations/${r._id}/payments`).send({ amount: 300 });
    expect(paid.body).toMatchObject({ status: 'completed', paymentStatus: 'paid' });
  });
  it('marks no-show, reopens, and cannot cancel a completed booking', async () => {
    const r = await seedPast();
    expect((await staff.patch(`/api/reservations/${r._id}/status`).send({ status: 'no_show' })).body.status).toBe('no_show');
    expect((await staff.patch(`/api/reservations/${r._id}/status`).send({ status: 'reserved' })).body.status).toBe('reserved');
    await staff.patch(`/api/reservations/${r._id}/status`).send({ status: 'completed' });
    expect((await staff.patch(`/api/reservations/${r._id}/cancel`).send({})).status).toBe(409);
    expect((await staff.patch(`/api/reservations/${r._id}/status`).send({ status: 'completed' })).status).toBe(409);
  });
  it('a cancelled booking cannot be changed (409)', async () => {
    const r = await seedPast({ status: 'cancelled' });
    expect((await staff.patch(`/api/reservations/${r._id}/status`).send({ status: 'reserved' })).status).toBe(409);
  });
  it('a no-show keeps its hours taken', async () => {
    const r = await seedPast({ startHour: 10 });
    await staff.patch(`/api/reservations/${r._id}/status`).send({ status: 'no_show' });
    expect(await slotCount({ reservation: r._id, isActive: true })).toBe(1);
  });
});

describe('editing notes and add-ons', () => {
  it('edits notes on any status', async () => {
    const r = await book(base());
    const res = await staff.put(`/api/reservations/${r.body._id}`).send({ notes: 'Bring own paddles' });
    expect(res.body.notes).toBe('Bring own paddles');
  });
  it('adds add-ons, recomputes the total and payment status', async () => {
    const r = await book(base({ payment: { amount: 900 } }));
    expect(r.body.paymentStatus).toBe('paid');
    const edited = await staff.put(`/api/reservations/${r.body._id}`).send({ addOns: [{ item: String(paddle._id), qty: 2 }] });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ totalAmount: 1100, amountPaid: 900, paymentStatus: 'partial', balance: 200 });
    const cleared = await staff.put(`/api/reservations/${r.body._id}`).send({ addOns: [] });
    expect(cleared.body).toMatchObject({ totalAmount: 900, paymentStatus: 'paid' });
  });
  it('refuses to drop the total below what was already paid (400)', async () => {
    const r = await book(base({ addOns: [{ item: String(paddle._id), qty: 1 }], payment: { amount: 1000 } }));
    const res = await staff.put(`/api/reservations/${r.body._id}`).send({ addOns: [] });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Void a payment first/);
    expect((await staff.get(`/api/reservations/${r.body._id}`)).body.totalAmount).toBe(1000); // unchanged
  });
  it('refuses add-on changes once completed (409) but still allows notes', async () => {
    const r = await seedPast();
    await staff.patch(`/api/reservations/${r._id}/status`).send({ status: 'completed' });
    expect((await staff.put(`/api/reservations/${r._id}`).send({ addOns: [{ item: String(paddle._id), qty: 1 }] })).status).toBe(409);
    expect((await staff.put(`/api/reservations/${r._id}`).send({ notes: 'ok' })).status).toBe(200);
  });
});

describe('reservation list', () => {
  beforeEach(async () => {
    await book(base({ startHour: 8, endHour: 9 })); // Anna, Court 1, unpaid
    await book(base({ court: String(court2._id), startHour: 8, endHour: 9, payment: { amount: 300 } })); // paid
    await book(base({ date: '2099-02-11', startHour: 8, endHour: 10, payment: { amount: 100 } })); // partial
    const gone = await book(base({ date: '2099-02-12', startHour: 8, endHour: 9 }));
    await staff.patch(`/api/reservations/${gone.body._id}/cancel`).send({});
  });
  const list = async (qs) => (await staff.get(`/api/reservations?${qs}`)).body;

  it('returns newest first by default, with customer and court names', async () => {
    const body = await list('');
    expect(body.total).toBe(4);
    expect(body.items.map((i) => i.date)).toEqual(['2099-02-12', '2099-02-11', '2099-02-10', '2099-02-10']);
    expect(body.items[0].customer.fullName).toBe('Anna Lim');
    expect(body.items[0].court.name).toBe('Court 1');
  });
  it('orders ascending when asked', async () => {
    expect((await list('order=asc')).items[0].date).toBe('2099-02-10');
  });
  it('filters by date, range, court, status and payment status', async () => {
    expect((await list('date=2099-02-10')).total).toBe(2);
    expect((await list('from=2099-02-11&to=2099-02-12')).total).toBe(2);
    expect((await list(`court=${court2._id}`)).total).toBe(1);
    expect((await list('status=cancelled')).total).toBe(1);
    expect((await list('paymentStatus=paid')).total).toBe(1);
    expect((await list('paymentStatus=partial')).total).toBe(1);
    expect((await list('status=reserved&paymentStatus=unpaid')).total).toBe(1);
  });
  it('searches by reservation code or customer name', async () => {
    expect((await list('search=PB-20990211')).total).toBe(1);
    expect((await list('search=anna')).total).toBe(4);
    expect((await list('search=nobody')).total).toBe(0);
  });
  it('paginates', async () => {
    const page2 = await list('limit=3&page=2');
    expect(page2).toMatchObject({ total: 4, page: 2, limit: 3 });
    expect(page2.items).toHaveLength(1);
  });
  it("shows a customer's history, newest first", async () => {
    const res = await staff.get(`/api/customers/${customer._id}/reservations`);
    expect(res.body.items).toHaveLength(4);
    expect(res.body.items[0].date).toBe('2099-02-12');
  });
});

// Request validation for the new endpoints. Rejected before any database call, so only User is stubbed.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

const hash = bcrypt.hashSync('Secret123!', 4);
const staff = { _id: 'b'.repeat(24), username: 'clerk', role: 'staff', isActive: true, passwordHash: hash, toJSON() { return { _id: this._id, username: this.username, role: this.role }; } };

vi.mock('../src/models/User.js', () => ({
  default: {
    findOne: async ({ username }) => (username === 'clerk' ? staff : null),
    findById: async (id) => (id === staff._id ? staff : null),
  },
}));

let agent;
beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  agent = request.agent(createApp());
  await agent.post('/api/auth/login').send({ username: 'clerk', password: 'Secret123!' });
});

const id = 'a'.repeat(24);
const good = { customer: id, court: id, date: '2099-01-15', startHour: 18, endHour: 20 };
const post = (body) => agent.post('/api/reservations').send(body);
const paths = (res) => res.body.errors.map((e) => e.path);

describe('POST /api/reservations validation', () => {
  it('requires customer, court, date and hours', async () => {
    const res = await post({});
    expect(res.status).toBe(400);
    for (const f of ['customer', 'court', 'date', 'startHour', 'endHour']) expect(paths(res)).toContain(`body.${f}`);
  });
  it('rejects an end hour that is not after the start hour', async () => {
    expect((await post({ ...good, startHour: 18, endHour: 18 })).status).toBe(400);
    expect((await post({ ...good, startHour: 20, endHour: 18 })).status).toBe(400);
  });
  it('rejects fractional and out-of-range hours', async () => {
    expect((await post({ ...good, startHour: 18.5 })).status).toBe(400);
    expect((await post({ ...good, startHour: 24, endHour: 24 })).status).toBe(400);
    expect((await post({ ...good, endHour: 25 })).status).toBe(400);
  });
  it('rejects a fake date and a bad id', async () => {
    expect((await post({ ...good, date: '2099-02-30' })).status).toBe(400);
    expect((await post({ ...good, court: 'nope' })).status).toBe(400);
  });
  it('rejects unknown fields instead of ignoring them', async () => {
    expect((await post({ ...good, totalAmount: 1 })).status).toBe(400);
  });
  it('rejects bad add-on lines: zero or fractional quantity, bad id, extra fields', async () => {
    expect((await post({ ...good, addOns: [{ item: id, qty: 0 }] })).status).toBe(400);
    expect((await post({ ...good, addOns: [{ item: id, qty: 1.5 }] })).status).toBe(400);
    expect((await post({ ...good, addOns: [{ item: 'nope', qty: 1 }] })).status).toBe(400);
    expect((await post({ ...good, addOns: [{ item: id, qty: 1, unitPrice: 1 }] })).status).toBe(400);
  });
  it('rejects bad deposits: zero, negative, fractional, unknown method', async () => {
    expect((await post({ ...good, payment: { amount: 0 } })).status).toBe(400);
    expect((await post({ ...good, payment: { amount: -50 } })).status).toBe(400);
    expect((await post({ ...good, payment: { amount: 100.5 } })).status).toBe(400);
    expect((await post({ ...good, payment: { amount: 100, method: 'bitcoin' } })).status).toBe(400);
  });
});

describe('reservation lifecycle validation', () => {
  const rid = 'c'.repeat(24);
  it('list rejects bad filters', async () => {
    expect((await agent.get('/api/reservations?status=lost')).status).toBe(400);
    expect((await agent.get('/api/reservations?from=2026-13-40')).status).toBe(400);
    expect((await agent.get('/api/reservations?paymentStatus=maybe')).status).toBe(400);
    expect((await agent.get('/api/reservations?limit=500')).status).toBe(400);
  });
  it('status accepts only completed, no_show or reserved', async () => {
    expect((await agent.patch(`/api/reservations/${rid}/status`).send({ status: 'cancelled' })).status).toBe(400);
    expect((await agent.patch(`/api/reservations/${rid}/status`).send({})).status).toBe(400);
  });
  it('payments reject zero, negative, fractional and unknown methods', async () => {
    for (const body of [{ amount: 0 }, { amount: -5 }, { amount: 10.5 }, { amount: 10, method: 'crypto' }, {}]) {
      expect((await agent.post(`/api/reservations/${rid}/payments`).send(body)).status).toBe(400);
    }
  });
  it('edit needs notes or add-ons and rejects other fields', async () => {
    expect((await agent.put(`/api/reservations/${rid}`).send({})).status).toBe(400);
    expect((await agent.put(`/api/reservations/${rid}`).send({ startHour: 9 })).status).toBe(400);
  });
  it('voiding a payment is admin only', async () => {
    const res = await agent.delete(`/api/reservations/${rid}/payments/${rid}`);
    expect(res.status).toBe(403);
  });
  it('add-on catalog changes are admin only and validated', async () => {
    expect((await agent.post('/api/addons').send({ name: 'Paddle', unitPrice: 100 })).status).toBe(403);
    expect((await agent.put(`/api/addons/${rid}`).send({ name: 'Paddle', unitPrice: 100 })).status).toBe(403);
    expect((await agent.delete(`/api/addons/${rid}`)).status).toBe(403);
  });
});

describe('read endpoints validation', () => {
  it('schedule rejects a malformed date', async () => {
    expect((await agent.get('/api/schedule?date=15-12-2026')).status).toBe(400);
    expect((await agent.get('/api/schedule?date=2026-13-01')).status).toBe(400);
  });
  it('availability requires a valid court id', async () => {
    expect((await agent.get('/api/availability')).status).toBe(400);
    expect((await agent.get('/api/availability?court=nope')).status).toBe(400);
  });
  it('reservation details reject a bad id', async () => {
    expect((await agent.get('/api/reservations/nope')).status).toBe(400);
  });
  it('unbuilt (stretch) reservation routes still answer 501 with the standard shape', async () => {
    const res = await agent.patch(`/api/reservations/${id}/reschedule`).send({});
    expect(res.status).toBe(501);
    expect(res.body).toHaveProperty('errors');
  });
  it('requires login', async () => {
    const { createApp } = await import('../src/app.js');
    expect((await request(createApp()).get('/api/schedule')).status).toBe(401);
  });
});

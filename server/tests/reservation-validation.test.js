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
  it('rejects unknown fields instead of ignoring them (add-ons come on Day 3)', async () => {
    const res = await post({ ...good, addOns: [{ item: id, qty: 1 }] });
    expect(res.status).toBe(400);
  });
  it('rejects bad deposits: zero, negative, fractional, unknown method', async () => {
    expect((await post({ ...good, payment: { amount: 0 } })).status).toBe(400);
    expect((await post({ ...good, payment: { amount: -50 } })).status).toBe(400);
    expect((await post({ ...good, payment: { amount: 100.5 } })).status).toBe(400);
    expect((await post({ ...good, payment: { amount: 100, method: 'bitcoin' } })).status).toBe(400);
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
  it('unbuilt reservation routes still answer 501 with the standard shape', async () => {
    const res = await agent.patch(`/api/reservations/${id}/cancel`).send({});
    expect(res.status).toBe(501);
    expect(res.body).toHaveProperty('errors');
  });
  it('requires login', async () => {
    const { createApp } = await import('../src/app.js');
    expect((await request(createApp()).get('/api/schedule')).status).toBe(401);
  });
});

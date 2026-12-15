// Report and dashboard request validation. Rejected before any database call, so only User is stubbed.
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

describe('report validation', () => {
  it('revenue rejects bad dates, bad grouping and a reversed range', async () => {
    for (const qs of ['from=2026-13-01', 'to=15-12-2026', 'groupBy=week', 'from=2026-12-16&to=2026-12-15']) {
      const res = await agent.get(`/api/reports/revenue?${qs}`);
      expect(res.status, qs).toBe(400);
      expect(res.body.errors.length).toBeGreaterThan(0);
    }
  });
  it('revenue limits day grouping to a year (400 from the service, before any query)', async () => {
    const res = await agent.get('/api/reports/revenue?from=2024-01-01&to=2026-12-31&groupBy=day');
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/limited to 366 days/);
  });
  it('utilization rejects bad and reversed dates', async () => {
    expect((await agent.get('/api/reports/utilization?from=nope')).status).toBe(400);
    expect((await agent.get('/api/reports/utilization?from=2026-12-16&to=2026-12-15')).status).toBe(400);
  });
  it('unpaid rejects a bad date and an out-of-range limit', async () => {
    expect((await agent.get('/api/reports/unpaid?date=2026-02-30')).status).toBe(400);
    expect((await agent.get('/api/reports/unpaid?limit=0')).status).toBe(400);
    expect((await agent.get('/api/reports/unpaid?limit=501')).status).toBe(400);
  });
  it('dashboard summary rejects a bad date', async () => {
    expect((await agent.get('/api/dashboard/summary?date=yesterday')).status).toBe(400);
  });
  it('all of them need a login', async () => {
    const { createApp } = await import('../src/app.js');
    const anon = request(createApp());
    for (const path of ['/api/reports/revenue', '/api/reports/utilization', '/api/reports/unpaid', '/api/dashboard/summary']) {
      expect((await anon.get(path)).status, path).toBe(401);
    }
  });
});

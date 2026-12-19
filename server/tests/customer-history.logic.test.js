// A customer's booking history is paged, and its totals cover every booking. No database: the grouping result is
// turned into totals by a pure function, and the page rules are checked on the route (rejected before any query).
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

const { totalsFromGroup } = await import('../src/services/customerService.js');

describe('totalsFromGroup', () => {
  it('passes the grouped numbers through', () => {
    expect(totalsFromGroup({ _id: null, bookings: 3, paid: 1200, owing: 450 })).toEqual({ bookings: 3, paid: 1200, owing: 450 });
  });
  it('is all zeros for a customer with no counted bookings', () => {
    expect(totalsFromGroup(undefined)).toEqual({ bookings: 0, paid: 0, owing: 0 });
  });
});

describe('GET /api/customers/:id/reservations paging rules', () => {
  const id = 'a'.repeat(24);
  let agent;
  beforeAll(async () => {
    const { createApp } = await import('../src/app.js');
    agent = request.agent(createApp());
    await agent.post('/api/auth/login').send({ username: 'clerk', password: 'Secret123!' });
  });

  it.each(['page=0', 'page=-1', 'page=abc', 'limit=0', 'limit=101', 'limit=1000', 'limit=x'])('rejects %s with 400', async (qs) => {
    const res = await agent.get(`/api/customers/${id}/reservations?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.errors.length).toBeGreaterThan(0);
  });

  it('rejects a bad customer id', async () => {
    expect((await agent.get('/api/customers/nope/reservations?page=1')).status).toBe(400);
  });
});

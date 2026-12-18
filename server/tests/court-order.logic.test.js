// Court reordering rules and who may reorder. No database needed (only User is stubbed).
import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { assertCompleteOrder, nextSortOrder, orderOperations } from '../src/lib/courtOrder.js';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
const hash = bcrypt.hashSync('Secret123!', 4);
const mk = (_id, username, role) => ({ _id, username, role, isActive: true, passwordHash: hash, toJSON() { return { _id, username, role }; } });
const people = [mk('a'.repeat(24), 'boss', 'admin'), mk('b'.repeat(24), 'clerk', 'staff')];
vi.mock('../src/models/User.js', () => ({
  default: { findOne: async ({ username }) => people.find((p) => p.username === username) ?? null, findById: async (id) => people.find((p) => p._id === id) ?? null },
}));

const status = (fn) => {
  try {
    fn();
    return 200;
  } catch (e) {
    return e.status;
  }
};

describe('assertCompleteOrder', () => {
  const have = ['1', '2', '3'];
  it('accepts any permutation of all the courts', () => {
    expect(status(() => assertCompleteOrder(have, ['3', '1', '2']))).toBe(200);
    expect(status(() => assertCompleteOrder(have, ['1', '2', '3']))).toBe(200);
  });
  it('rejects duplicates with 400', () => {
    expect(status(() => assertCompleteOrder(have, ['1', '1', '2']))).toBe(400);
  });
  it('rejects a list that is missing a court, has an extra one, or an unknown one (409: refresh)', () => {
    expect(status(() => assertCompleteOrder(have, ['1', '2']))).toBe(409);
    expect(status(() => assertCompleteOrder(have, ['1', '2', '3', '4']))).toBe(409);
    expect(status(() => assertCompleteOrder(have, ['1', '2', '9']))).toBe(409);
  });
  it('compares ids as text, so ObjectId-like values work', () => {
    expect(status(() => assertCompleteOrder([{ toString: () => 'a' }, { toString: () => 'b' }], ['b', 'a']))).toBe(200);
  });
});

describe('orderOperations and nextSortOrder', () => {
  it('numbers the courts 0, 1, 2 in the order given', () => {
    expect(orderOperations(['c', 'a', 'b']).map((o) => [o.updateOne.filter._id, o.updateOne.update.$set.sortOrder])).toEqual([['c', 0], ['a', 1], ['b', 2]]);
  });
  it('puts a new court after the last numbered one', () => {
    expect(nextSortOrder([{ sortOrder: 0 }, { sortOrder: 4 }, { sortOrder: 2 }])).toBe(5);
  });
  it('starts at 0 when no court has a number yet, or there are none', () => {
    expect(nextSortOrder([{}, {}])).toBe(0);
    expect(nextSortOrder([])).toBe(0);
  });
});

describe('PUT /api/courts/order permissions and validation', () => {
  let boss;
  let clerk;
  beforeAll(async () => {
    const { createApp } = await import('../src/app.js');
    boss = request.agent(createApp());
    clerk = request.agent(createApp());
    await boss.post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
    await clerk.post('/api/auth/login').send({ username: 'clerk', password: 'Secret123!' });
  });
  const id = (c) => c.repeat(24);
  it('staff cannot reorder (403)', async () => {
    expect((await clerk.put('/api/courts/order').send({ ids: [id('c')] })).status).toBe(403);
  });
  it('rejects an empty list, a bad id and extra fields before any database call', async () => {
    expect((await boss.put('/api/courts/order').send({ ids: [] })).status).toBe(400);
    expect((await boss.put('/api/courts/order').send({ ids: ['nope'] })).status).toBe(400);
    expect((await boss.put('/api/courts/order').send({})).status).toBe(400);
    expect((await boss.put('/api/courts/order').send({ ids: [id('c')], extra: 1 })).status).toBe(400);
  });
});

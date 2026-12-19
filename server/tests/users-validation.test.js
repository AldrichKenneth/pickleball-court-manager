// Users endpoints: who may call them and what is rejected before any database call. Only User is stubbed.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

const hash = bcrypt.hashSync('Secret123!', 4);
const mk = (_id, username, role) => ({ _id, username, role, isActive: true, passwordHash: hash, tokenVersion: 0, async save() {}, toJSON() { return { _id, username, role }; } });
const admin = mk('a'.repeat(24), 'boss', 'admin');
const staff = mk('b'.repeat(24), 'clerk', 'staff');
const people = [admin, staff];

vi.mock('../src/models/User.js', () => ({
  default: {
    findOne: async ({ username }) => people.find((p) => p.username === username) ?? null,
    findById: async (id) => people.find((p) => p._id === id) ?? null,
  },
}));

let boss;
let clerk;
beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  boss = request.agent(createApp());
  clerk = request.agent(createApp());
  await boss.post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
  await clerk.post('/api/auth/login').send({ username: 'clerk', password: 'Secret123!' });
});

const id = 'c'.repeat(24);
const paths = (res) => res.body.errors.map((e) => e.path);

describe('users: admin only', () => {
  it('staff get 403 on every users endpoint', async () => {
    expect((await clerk.get('/api/users')).status).toBe(403);
    expect((await clerk.post('/api/users').send({})).status).toBe(403);
    expect((await clerk.put(`/api/users/${id}`).send({ role: 'admin' })).status).toBe(403);
    expect((await clerk.post(`/api/users/${id}/password`).send({ password: 'newpassword1' })).status).toBe(403);
    expect((await clerk.patch(`/api/users/${id}/status`).send({ isActive: false })).status).toBe(403);
  });
});

describe('POST /api/users validation', () => {
  const post = (body) => boss.post('/api/users').send(body);
  it('needs a name, username and password, in plain words', async () => {
    const res = await post({});
    expect(res.status).toBe(400);
    expect(paths(res)).toEqual(expect.arrayContaining(['body.name', 'body.username', 'body.password']));
    expect(res.body.errors.every((e) => !/invalid input|expected/i.test(e.message))).toBe(true);
  });
  it('rejects a short password, a long password and a bad username', async () => {
    const base = { name: 'Ana', username: 'ana', password: 'longenough1' };
    expect(paths(await post({ ...base, password: 'short' }))).toContain('body.password');
    expect(paths(await post({ ...base, password: 'x'.repeat(73) }))).toContain('body.password');
    expect(paths(await post({ ...base, password: '😀'.repeat(24) }))).toContain('body.password'); // 24 characters but 96 bytes
    expect(paths(await post({ ...base, username: 'ana lim' }))).toContain('body.username');
    expect(paths(await post({ ...base, username: 'an' }))).toContain('body.username');
  });
  it('rejects an unknown role and unknown fields', async () => {
    const base = { name: 'Ana', username: 'ana', password: 'longenough1' };
    expect((await post({ ...base, role: 'owner' })).status).toBe(400);
    expect((await post({ ...base, isActive: false })).status).toBe(400);
  });
});

describe('other users endpoints validation', () => {
  it('PUT needs something to change and a valid role', async () => {
    expect((await boss.put(`/api/users/${id}`).send({})).status).toBe(400);
    expect((await boss.put(`/api/users/${id}`).send({ role: 'owner' })).status).toBe(400);
    expect((await boss.put('/api/users/not-an-id').send({ name: 'X' })).status).toBe(400);
  });
  it('password reset rejects short passwords and extra fields', async () => {
    expect((await boss.post(`/api/users/${id}/password`).send({ password: 'short' })).status).toBe(400);
    expect((await boss.post(`/api/users/${id}/password`).send({})).status).toBe(400);
    expect((await boss.post(`/api/users/${id}/password`).send({ password: 'longenough1', role: 'admin' })).status).toBe(400);
  });
  it('status needs a true or false', async () => {
    expect((await boss.patch(`/api/users/${id}/status`).send({ isActive: 'no' })).status).toBe(400);
  });
  it('an admin cannot demote or deactivate themselves', async () => {
    const demote = await boss.put(`/api/users/${admin._id}`).send({ role: 'staff' });
    expect(demote.status).toBe(400);
    expect(demote.body.message).toMatch(/own admin role/);
    const off = await boss.patch(`/api/users/${admin._id}/status`).send({ isActive: false });
    expect(off.status).toBe(400);
    expect(off.body.message).toMatch(/own account/);
  });
});

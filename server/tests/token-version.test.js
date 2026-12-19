// Passwords and sessions: a password change signs out the other devices (tokenVersion), and bcrypt's 72-BYTE limit is
// enforced on every place a password is set. The User model is replaced by an in-memory stub that remembers changes.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

const hash = bcrypt.hashSync('Secret123!', 4);
const make = (_id, username, role) => ({
  _id,
  username,
  name: username,
  role,
  isActive: true,
  passwordHash: hash,
  tokenVersion: 0,
  async save() {},
  toJSON() { return { _id: this._id, username: this.username, role: this.role }; },
});
const people = [];

vi.mock('../src/models/User.js', () => ({
  default: {
    findOne: async ({ username }) => people.find((p) => p.username === username) ?? null,
    findById: async (id) => people.find((p) => p._id === id) ?? null,
  },
}));

let app;
beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  app = createApp();
});
beforeEach(() => {
  people.length = 0;
  people.push(make('a'.repeat(24), 'boss', 'admin'), make('b'.repeat(24), 'clerk', 'staff'));
});

const login = async (username, password = 'Secret123!') => {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ username, password });
  return { agent, res };
};
const user = (name) => people.find((p) => p.username === name);

describe('password change signs out other devices', () => {
  it('the old cookie stops working, the device that changed it stays in, and a new login works', async () => {
    const phone = (await login('clerk')).agent;
    const laptop = (await login('clerk')).agent;
    expect((await phone.get('/api/auth/me')).status).toBe(200);

    const change = await laptop.patch('/api/auth/password').send({ currentPassword: 'Secret123!', newPassword: 'brandnew456' });
    expect(change.status).toBe(200);
    expect(user('clerk').tokenVersion).toBe(1);

    expect((await phone.get('/api/auth/me')).status).toBe(401);
    expect((await laptop.get('/api/auth/me')).status).toBe(200); // got a fresh cookie
    expect((await login('clerk', 'brandnew456')).res.status).toBe(200);
  });

  it('a Bearer token from before the change is rejected, the one returned by the change works', async () => {
    const before = (await login('clerk')).res.body.token;
    const agent = (await login('clerk')).agent;
    const change = await agent.patch('/api/auth/password').send({ currentPassword: 'Secret123!', newPassword: 'brandnew456' });
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${before}`)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${change.body.token}`)).status).toBe(200);
  });

  it('a cookie issued before tokenVersion existed (no tv) still works until the first change', async () => {
    const old = jwt.sign({ sub: 'b'.repeat(24), role: 'staff' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${old}`)).status).toBe(200);
    user('clerk').tokenVersion = 1; // after a password change it no longer matches
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${old}`)).status).toBe(401);
  });

  it('works for accounts whose record has no tokenVersion at all', async () => {
    delete user('clerk').tokenVersion;
    const { agent, res } = await login('clerk');
    expect(res.status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });

  it('an admin resetting someone else\'s password signs that person out, not the admin', async () => {
    const boss = (await login('boss')).agent;
    const clerk = (await login('clerk')).agent;
    const res = await boss.post(`/api/users/${'b'.repeat(24)}/password`).send({ password: 'adminchose789' });
    expect(res.status).toBe(200);
    expect(user('clerk').tokenVersion).toBe(1);
    expect((await clerk.get('/api/auth/me')).status).toBe(401);
    expect((await boss.get('/api/auth/me')).status).toBe(200);
    expect((await login('clerk', 'adminchose789')).res.status).toBe(200);
  });

  it('a wrong current password changes nothing', async () => {
    const { agent } = await login('clerk');
    const res = await agent.patch('/api/auth/password').send({ currentPassword: 'nope', newPassword: 'brandnew456' });
    expect(res.status).toBe(400);
    expect(user('clerk').tokenVersion).toBe(0);
    expect((await agent.get('/api/auth/me')).status).toBe(200);
  });
});

describe('the 72-byte password limit (bcrypt ignores everything after it)', () => {
  const asClerk = async () => (await login('clerk')).agent;
  const own = (agent, newPassword) => agent.patch('/api/auth/password').send({ currentPassword: 'Secret123!', newPassword });
  const asAdmin = async () => (await login('boss')).agent;
  const reset = (agent, password) => agent.post(`/api/users/${'b'.repeat(24)}/password`).send({ password });

  const bytes72 = 'é'.repeat(36); // 36 characters, 72 bytes
  const bytes73 = `${'é'.repeat(36)}x`; // 37 characters, 73 bytes
  const emoji = '😀'.repeat(24); // 24 characters, 96 bytes

  it('is 72 bytes, not 72 characters', () => {
    expect(Buffer.byteLength(bytes72)).toBe(72);
    expect(Buffer.byteLength(bytes73)).toBe(73);
    expect(Buffer.byteLength(emoji)).toBe(96);
  });

  it('own password change: accepts 72 bytes, rejects 73 bytes and a 24-emoji password', async () => {
    expect((await own(await asClerk(), bytes73)).status).toBe(400);
    expect((await own(await asClerk(), emoji)).status).toBe(400);
    const tooLong = await own(await asClerk(), emoji);
    expect(tooLong.body.errors[0].message).toMatch(/72 bytes/);
    expect((await own(await asClerk(), bytes72)).status).toBe(200);
  });

  it('admin reset and new users: accepts 72 bytes, rejects 73 bytes and emoji', async () => {
    const boss = await asAdmin();
    expect((await reset(boss, bytes73)).status).toBe(400);
    expect((await reset(boss, emoji)).status).toBe(400);
    expect((await reset(boss, bytes72)).status).toBe(200);
    const create = (password) => boss.post('/api/users').send({ name: 'Ana', username: 'ana', password });
    expect((await create(emoji)).body.errors.map((e) => e.path)).toContain('body.password');
    expect((await create(bytes73)).status).toBe(400);
  });

  it('still wants at least 8 characters', async () => {
    expect((await own(await asClerk(), 'short')).status).toBe(400);
  });
});

describe('length limits on the login and user forms', () => {
  it('login refuses a huge username or password before touching the database', async () => {
    const a = await request(app).post('/api/auth/login').send({ username: 'x'.repeat(61), password: 'Secret123!' });
    expect(a.status).toBe(400);
    const b = await request(app).post('/api/auth/login').send({ username: 'boss', password: 'x'.repeat(201) });
    expect(b.status).toBe(400);
    expect(b.body.errors[0].message).toMatch(/too long/);
  });
  it('new users: name up to 80, username up to 30', async () => {
    const boss = (await login('boss')).agent;
    const base = { name: 'Ana', username: 'ana', password: 'longenough1' };
    const paths = async (body) => (await boss.post('/api/users').send({ ...base, ...body })).body.errors?.map((e) => e.path) ?? [];
    expect(await paths({ name: 'n'.repeat(81) })).toContain('body.name');
    expect(await paths({ username: 'u'.repeat(31) })).toContain('body.username');
    expect((await boss.put(`/api/users/${'c'.repeat(24)}`).send({ name: 'n'.repeat(81) })).status).toBe(400);
  });
});

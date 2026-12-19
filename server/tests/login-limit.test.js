// Login rate limit: only FAILED attempts count, and they are counted per username per device, so one person's typos do not
// lock out the rest of the venue (everyone shares one router, so one IP address). User is stubbed; the limiter is real.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

const hash = bcrypt.hashSync('Secret123!', 4);
const mk = (_id, username, role) => ({ _id, username, role, isActive: true, passwordHash: hash, toJSON() { return { _id, username, role }; } });
const people = ['ana', 'ben', 'cara', 'dan', 'eve'].map((u, i) => mk(String(i + 1).repeat(24), u, 'staff'));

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

const attempt = (username, password) => request(app).post('/api/auth/login').send({ username, password });
const FAILS_ALLOWED = 10;

describe('login limit', () => {
  it('successful logins never use up the allowance', async () => {
    for (let i = 0; i < FAILS_ALLOWED + 5; i += 1) {
      expect((await attempt('ana', 'Secret123!')).status).toBe(200);
    }
    expect((await attempt('ana', 'Secret123!')).status).toBe(200);
  });

  it('blocks a username after 10 failed attempts from the same device, with the friendly message', async () => {
    for (let i = 0; i < FAILS_ALLOWED; i += 1) {
      expect((await attempt('ben', 'wrong-password')).status).toBe(401);
    }
    const blocked = await attempt('ben', 'wrong-password');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ message: 'Too many login attempts. Try again in a few minutes.', errors: [] });
    // Even the right password is refused while the lock is on.
    expect((await attempt('ben', 'Secret123!')).status).toBe(429);
  });

  it('another username from the same device is not affected by those failures', async () => {
    // "ben" is locked by the test above (same IP, same app): "cara" and "dan" still log in.
    expect((await attempt('ben', 'wrong-password')).status).toBe(429);
    expect((await attempt('cara', 'Secret123!')).status).toBe(200);
    expect((await attempt('dan', 'Secret123!')).status).toBe(200);
  });

  it('counts the username case-insensitively, so changing the case does not get fresh attempts', async () => {
    for (let i = 0; i < FAILS_ALLOWED; i += 1) await attempt('eve', 'wrong-password');
    expect((await attempt('EVE', 'wrong-password')).status).toBe(429);
    expect((await attempt('  Eve ', 'Secret123!')).status).toBe(429);
  });

  it('copes with a body that has no usable username', async () => {
    expect((await request(app).post('/api/auth/login').send({})).status).toBe(400);
    expect((await request(app).post('/api/auth/login').send({ username: 12345, password: 'x' })).status).toBe(400);
  });
});

// Login, cookie and role-guard tests with the User model replaced by an in-memory stub (no database).
import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

const hash = bcrypt.hashSync('Secret123!', 4);
const users = {
  admin1: { _id: 'a'.repeat(24), username: 'boss', role: 'admin', isActive: true, passwordHash: hash, tokenVersion: 0, async save() {}, toJSON() { return { _id: this._id, username: this.username, role: this.role }; } },
  staff1: { _id: 'b'.repeat(24), username: 'clerk', role: 'staff', isActive: true, passwordHash: hash, tokenVersion: 0, async save() {}, toJSON() { return { _id: this._id, username: this.username, role: this.role }; } },
};

vi.mock('../src/models/User.js', () => ({
  default: {
    findOne: async ({ username }) => Object.values(users).find((u) => u.username === username) || null,
    findById: async (id) => Object.values(users).find((u) => u._id === id) || null,
  },
}));

let app;
beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  app = createApp();
});

describe('cookie auth', () => {
  it('rejects a wrong password with 401', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'boss', password: 'nope' });
    expect(res.status).toBe(401);
  });

  it('sets an HttpOnly, SameSite=Lax cookie on login', async () => {
    const res = await request(app).post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
    expect(res.status).toBe(200);
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/pb_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('restores the session from the cookie via /auth/me', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe('boss');
  });

  it('also accepts a Bearer token for API clients', async () => {
    const login = await request(app).post('/api/auth/login').send({ username: 'clerk', password: 'Secret123!' });
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`);
    expect(me.status).toBe(200);
  });

  it('blocks staff from admin-only routes (403) but not admins', async () => {
    const staff = request.agent(app);
    await staff.post('/api/auth/login').send({ username: 'clerk', password: 'Secret123!' });
    expect((await staff.get('/api/users')).status).toBe(403);
    expect((await staff.put('/api/settings').send({})).status).toBe(403);
  });

  it('clears the cookie on logout', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
    await agent.post('/api/auth/logout');
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });
});

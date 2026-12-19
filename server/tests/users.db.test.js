// The Users feature end to end against a temporary MongoDB. Run with: npm run test:db
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let app;
let User;
let boss;
let adminId;

const login = async (username, password) => {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ username, password });
  return { agent, res };
};

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  User = (await import('../src/models/User.js')).default;
  await User.init();
  const admin = await User.create({ name: 'Boss', username: 'boss', passwordHash: await bcrypt.hash('Secret123!', 4), role: 'admin' });
  adminId = String(admin._id);
  const { createApp } = await import('../src/app.js');
  app = createApp();
  boss = (await login('boss', 'Secret123!')).agent;
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('creating staff', () => {
  it('creates a staff user, lower-casing the username and never returning the password hash', async () => {
    const res = await boss.post('/api/users').send({ name: 'Ana Cruz', username: 'Ana.Cruz', password: 'firstpass123' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Ana Cruz', username: 'ana.cruz', role: 'staff', isActive: true });
    expect(res.body.passwordHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/firstpass123/);
  });
  it('rejects a duplicate username with 409', async () => {
    const res = await boss.post('/api/users').send({ name: 'Other Ana', username: 'ana.cruz', password: 'firstpass123' });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/already in use/);
  });
  it('the new user can log in', async () => {
    expect((await login('ana.cruz', 'firstpass123')).res.status).toBe(200);
  });
  it('lists everyone, active first, without hashes', async () => {
    const res = await boss.get('/api/users');
    expect(res.status).toBe(200);
    expect(res.body.items.map((u) => u.username).sort()).toEqual(['ana.cruz', 'boss']);
    expect(res.body.items.every((u) => u.passwordHash === undefined)).toBe(true);
  });
});

describe('staff cannot manage users', () => {
  it('a staff session gets 403', async () => {
    const { agent } = await login('ana.cruz', 'firstpass123');
    expect((await agent.get('/api/users')).status).toBe(403);
    expect((await agent.post('/api/users').send({ name: 'X', username: 'xxx', password: 'longenough1' })).status).toBe(403);
  });
});

describe('editing', () => {
  it('changes name and role', async () => {
    const ana = await User.findOne({ username: 'ana.cruz' });
    const res = await boss.put(`/api/users/${ana._id}`).send({ name: 'Ana C.', role: 'admin' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Ana C.', role: 'admin' });
    await boss.put(`/api/users/${ana._id}`).send({ role: 'staff' });
  });
  it('404 for an unknown user', async () => {
    expect((await boss.put(`/api/users/${'f'.repeat(24)}`).send({ name: 'Ghost' })).status).toBe(404);
  });
  it('an admin cannot demote or deactivate themselves', async () => {
    expect((await boss.put(`/api/users/${adminId}`).send({ role: 'staff' })).status).toBe(400);
    expect((await boss.patch(`/api/users/${adminId}/status`).send({ isActive: false })).status).toBe(400);
    expect((await boss.get('/api/users')).status).toBe(200); // still an admin
  });
});

describe('password reset', () => {
  it('an admin sets a new password: the old one stops working, the new one works', async () => {
    const ana = await User.findOne({ username: 'ana.cruz' });
    const res = await boss.post(`/api/users/${ana._id}/password`).send({ password: 'brandnew456' });
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/Ana C\./);
    expect((await login('ana.cruz', 'firstpass123')).res.status).toBe(401);
    expect((await login('ana.cruz', 'brandnew456')).res.status).toBe(200);
  });
  it('rejects a too-short password and leaves the old one working', async () => {
    const ana = await User.findOne({ username: 'ana.cruz' });
    expect((await boss.post(`/api/users/${ana._id}/password`).send({ password: 'short' })).status).toBe(400);
    expect((await login('ana.cruz', 'brandnew456')).res.status).toBe(200);
  });
  it('a person can change their own password with the current one', async () => {
    const { agent } = await login('ana.cruz', 'brandnew456');
    expect((await agent.patch('/api/auth/password').send({ currentPassword: 'wrong', newPassword: 'selfchosen789' })).status).toBe(400);
    expect((await agent.patch('/api/auth/password').send({ currentPassword: 'brandnew456', newPassword: 'selfchosen789' })).status).toBe(200);
    expect((await login('ana.cruz', 'selfchosen789')).res.status).toBe(200);
  });
});

describe('deactivating', () => {
  it('a deactivated user cannot log in, and a session already open stops working at once', async () => {
    const { agent } = await login('ana.cruz', 'selfchosen789');
    expect((await agent.get('/api/customers')).status).toBe(200);
    const ana = await User.findOne({ username: 'ana.cruz' });
    expect((await boss.patch(`/api/users/${ana._id}/status`).send({ isActive: false })).body.isActive).toBe(false);
    expect((await agent.get('/api/customers')).status).toBe(401);
    expect((await login('ana.cruz', 'selfchosen789')).res.status).toBe(401);
  });
  it('can be switched back on', async () => {
    const ana = await User.findOne({ username: 'ana.cruz' });
    expect((await boss.patch(`/api/users/${ana._id}/status`).send({ isActive: true })).body.isActive).toBe(true);
    expect((await login('ana.cruz', 'selfchosen789')).res.status).toBe(200);
  });
});

describe('sessions after a password change', () => {
  it('changing your own password signs out your other devices but not this one, and the version is stored', async () => {
    const phone = (await login('ana.cruz', 'selfchosen789')).agent;
    const laptop = (await login('ana.cruz', 'selfchosen789')).agent;
    expect((await phone.get('/api/auth/me')).status).toBe(200);
    const before = (await User.findOne({ username: 'ana.cruz' })).tokenVersion ?? 0;

    expect((await laptop.patch('/api/auth/password').send({ currentPassword: 'selfchosen789', newPassword: 'changedagain012' })).status).toBe(200);

    expect((await User.findOne({ username: 'ana.cruz' })).tokenVersion).toBe(before + 1);
    expect((await phone.get('/api/auth/me')).status).toBe(401);
    expect((await laptop.get('/api/auth/me')).status).toBe(200);
  });
  it('an admin reset signs the person out everywhere', async () => {
    const ana = await User.findOne({ username: 'ana.cruz' });
    const { agent } = await login('ana.cruz', 'changedagain012');
    expect((await agent.get('/api/auth/me')).status).toBe(200);
    expect((await boss.post(`/api/users/${ana._id}/password`).send({ password: 'resetbyadmin345' })).status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    expect((await boss.get('/api/auth/me')).status).toBe(200);
    expect((await login('ana.cruz', 'resetbyadmin345')).res.status).toBe(200);
  });
  it('the version number is never sent to the browser', async () => {
    const list = await boss.get('/api/users');
    expect(JSON.stringify(list.body)).not.toMatch(/tokenVersion/);
    expect(JSON.stringify((await boss.get('/api/auth/me')).body)).not.toMatch(/tokenVersion/);
  });
  it('a password over 72 bytes is refused, so nothing is silently cut off', async () => {
    const ana = await User.findOne({ username: 'ana.cruz' });
    expect((await boss.post(`/api/users/${ana._id}/password`).send({ password: '😀'.repeat(24) })).status).toBe(400);
  });
});

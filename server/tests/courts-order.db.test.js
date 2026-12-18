// Reordering courts against a real (temporary) MongoDB. Run with: npm run test:db
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let boss;
let clerk;
let Court;
let ids; // by name

const names = async (url = '/api/courts') => (await boss.get(url)).body.items.map((c) => c.name);
const tomorrow = () => new Date(Date.now() + 86_400_000 + 8 * 3_600_000).toISOString().slice(0, 10);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const User = (await import('../src/models/User.js')).default;
  Court = (await import('../src/models/Court.js')).default;
  const Setting = (await import('../src/models/Setting.js')).default;
  await Setting.getMain();
  const pw = await bcrypt.hash('Secret123!', 4);
  await User.create([{ name: 'Boss', username: 'boss', passwordHash: pw, role: 'admin' }, { name: 'Clerk', username: 'clerk', passwordHash: pw, role: 'staff' }]);
  // Made the old way: no sortOrder at all (like courts created before this feature)
  await Court.collection.insertMany([
    { name: 'Court B', type: 'outdoor', status: 'active', offPeakRate: 300, peakRate: 400, notes: '' },
    { name: 'Court A', type: 'outdoor', status: 'active', offPeakRate: 300, peakRate: 400, notes: '' },
    { name: 'Court C', type: 'indoor', status: 'active', offPeakRate: 400, peakRate: 500, notes: '' },
  ]);
  ids = Object.fromEntries((await Court.find().lean()).map((c) => [c.name, String(c._id)]));
  const { createApp } = await import('../src/app.js');
  const app = createApp();
  boss = request.agent(app);
  clerk = request.agent(app);
  await boss.post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
  await clerk.post('/api/auth/login').send({ username: 'clerk', password: 'Secret123!' });
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('court order', () => {
  it('courts without a saved order still list by name', async () => {
    expect(await names()).toEqual(['Court A', 'Court B', 'Court C']);
  });
  it('an admin saves a new order, and every list follows it', async () => {
    const res = await boss.put('/api/courts/order').send({ ids: [ids['Court C'], ids['Court A'], ids['Court B']] });
    expect(res.status).toBe(200);
    expect(res.body.items.map((c) => c.name)).toEqual(['Court C', 'Court A', 'Court B']);
    expect(await names()).toEqual(['Court C', 'Court A', 'Court B']);
    const day = (await boss.get(`/api/schedule?date=${tomorrow()}`)).body;
    expect(day.courts.map((c) => c.name)).toEqual(['Court C', 'Court A', 'Court B']);
    const util = (await boss.get(`/api/reports/utilization?from=${tomorrow()}&to=${tomorrow()}`)).body;
    expect(util.courts.map((c) => c.name)).toEqual(['Court C', 'Court A', 'Court B']);
  });
  it('the order survives editing a court', async () => {
    const res = await boss.put(`/api/courts/${ids['Court A']}`).send({ name: 'Court A', type: 'outdoor', status: 'active', offPeakRate: 350, peakRate: 450, notes: '' });
    expect(res.status).toBe(200);
    expect(await names()).toEqual(['Court C', 'Court A', 'Court B']);
  });
  it('the status filter keeps the chosen order', async () => {
    await boss.put(`/api/courts/${ids['Court B']}`).send({ name: 'Court B', type: 'outdoor', status: 'maintenance', offPeakRate: 300, peakRate: 400, notes: '' });
    expect(await names('/api/courts?status=active')).toEqual(['Court C', 'Court A']);
    await boss.put(`/api/courts/${ids['Court B']}`).send({ name: 'Court B', type: 'outdoor', status: 'active', offPeakRate: 300, peakRate: 400, notes: '' });
  });
  it('a new court goes to the end', async () => {
    const res = await boss.post('/api/courts').send({ name: 'Court D', offPeakRate: 300, peakRate: 400 });
    expect(res.status).toBe(201);
    expect(await names()).toEqual(['Court C', 'Court A', 'Court B', 'Court D']);
    ids['Court D'] = res.body._id;
  });
  it('a deleted court leaves the rest in order, and the next new court still goes last', async () => {
    expect((await boss.delete(`/api/courts/${ids['Court A']}`)).status).toBe(200);
    expect(await names()).toEqual(['Court C', 'Court B', 'Court D']);
    await boss.post('/api/courts').send({ name: 'Court E', offPeakRate: 300, peakRate: 400 });
    expect(await names()).toEqual(['Court C', 'Court B', 'Court D', 'Court E']);
  });
  it('refuses a stale list (a court is missing) with 409 and changes nothing', async () => {
    const before = await names();
    const res = await boss.put('/api/courts/order').send({ ids: [ids['Court C'], ids['Court B']] });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Refresh/);
    expect(await names()).toEqual(before);
  });
  it('refuses a list with a repeated court (400) and an unknown court (409)', async () => {
    expect((await boss.put('/api/courts/order').send({ ids: [ids['Court C'], ids['Court C'], ids['Court B'], ids['Court D']] })).status).toBe(400);
    const all = (await Court.find().lean()).map((c) => String(c._id));
    expect((await boss.put('/api/courts/order').send({ ids: [...all.slice(1), 'f'.repeat(24)] })).status).toBe(409);
  });
  it('staff cannot reorder', async () => {
    const all = (await Court.find().lean()).map((c) => String(c._id));
    expect((await clerk.put('/api/courts/order').send({ ids: all })).status).toBe(403);
  });
});

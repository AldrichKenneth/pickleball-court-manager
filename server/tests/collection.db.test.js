// Every request in docs/pickleball-manager.postman_collection.json must hit a real route.
// Run with: npm run test:db   (keeps the API collection honest when routes change)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/pickleball-manager.postman_collection.json');
const collection = JSON.parse(fs.readFileSync(file, 'utf8'));
const flat = (items, folder = '') => items.flatMap((i) => (i.item ? flat(i.item, i.name) : [{ folder, ...i }]));
// Log out goes last: it clears the session cookie the other requests rely on.
const all = flat(collection.item);
const requests = [...all.filter((r) => !r.request.url.raw.endsWith('/auth/logout')), ...all.filter((r) => r.request.url.raw.endsWith('/auth/logout'))];
const ID = 'a'.repeat(24);

let mongod;
let agent;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const User = (await import('../src/models/User.js')).default;
  await User.create({ name: 'Admin', username: 'admin', passwordHash: await bcrypt.hash('ChangeMe123!', 4), role: 'admin' });
  const { createApp } = await import('../src/app.js');
  agent = request.agent(createApp());
  expect((await agent.post('/api/auth/login').send({ username: 'admin', password: 'ChangeMe123!' })).status).toBe(200);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('API collection', () => {
  it('has requests', () => {
    expect(requests.length).toBeGreaterThan(30);
  });
  it.each(requests.map((r) => [`${r.request.method} ${r.request.url.raw.replace('{{baseUrl}}', '')} (${r.name})`, r]))('%s hits a real route', async (_label, r) => {
    const raw = r.request.url.raw.replace('{{baseUrl}}', '/api').replaceAll(/{{\w+}}/g, ID);
    const body = r.request.body ? JSON.parse(r.request.body.raw.replaceAll(/{{\w+}}/g, ID)) : undefined;
    const method = r.request.method.toLowerCase();
    const res = await (body ? agent[method](raw).send(body) : agent[method](raw));
    expect(res.body.message ?? '', raw).not.toMatch(/^No route for/);
    expect(res.status, raw).not.toBe(501);
    if (!raw.endsWith('/auth/login')) expect(res.status, `${raw} should be logged in`).not.toBe(401);
    expect(res.status, `${raw} ${JSON.stringify(res.body)}`).toBeLessThan(500);
  });
});

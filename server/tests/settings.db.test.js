// Settings against a temporary MongoDB: the business details (printed on receipts and the availability image).
// Run with: npm run test:db
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

let mongod;
let app;
let boss;
let staff;

const login = async (username, password) => {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ username, password });
  return agent;
};

const full = {
  venueName: 'The Pickle Yard',
  venueAddress: '12 Court St., Manila',
  contactNumber: '0917 000 0000',
  facebookPage: 'facebook.com/thepickleyard',
  bookingLink: 'thepickleyard.example/book',
  openHour: 6,
  closeHour: 22,
  peakStartHour: 17,
  peakEndHour: 22,
};

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  const User = (await import('../src/models/User.js')).default;
  await User.init();
  const passwordHash = await bcrypt.hash('Secret123!', 4);
  await User.create({ name: 'Boss', username: 'boss', passwordHash, role: 'admin' });
  await User.create({ name: 'Ana Cruz', username: 'ana', passwordHash, role: 'staff' });
  // A settings document saved before the business details existed.
  await mongoose.connection.collection('settings').insertOne({ key: 'main', venueName: 'Old Venue', openHour: 7, closeHour: 21, peakStartHour: 17, peakEndHour: 21 });
  const { createApp } = await import('../src/app.js');
  app = createApp();
  boss = await login('boss', 'Secret123!');
  staff = await login('ana', 'Secret123!');
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

describe('business details', () => {
  it('fills in the placeholders for an older settings document, keeping its own values', async () => {
    const res = await staff.get('/api/settings');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      venueName: 'Old Venue',
      openHour: 7,
      venueAddress: '[Venue address]',
      contactNumber: '[Contact number]',
      facebookPage: '[Facebook page]',
      bookingLink: '[Booking link]',
    });
  });

  it('saves them trimmed, and everyone signed in reads them back', async () => {
    const put = await boss.put('/api/settings').send({ ...full, contactNumber: '  0917 000 0000  ' });
    expect(put.status).toBe(200);
    expect(put.body.contactNumber).toBe('0917 000 0000');
    const res = await staff.get('/api/settings');
    expect(res.body).toMatchObject({ ...full });
  });

  it('only an admin can change them', async () => {
    expect((await staff.put('/api/settings').send({ ...full, venueAddress: 'Elsewhere' })).status).toBe(403);
    expect((await staff.get('/api/settings')).body.venueAddress).toBe(full.venueAddress);
  });
});

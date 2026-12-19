// Request validation for customers and settings. These requests are rejected before any database call,
// so the User model is stubbed and no MongoDB is needed.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';

const hash = bcrypt.hashSync('Secret123!', 4);
const admin = { _id: 'a'.repeat(24), username: 'boss', role: 'admin', isActive: true, passwordHash: hash, toJSON() { return { _id: this._id, username: this.username, role: this.role }; } };

vi.mock('../src/models/User.js', () => ({
  default: {
    findOne: async ({ username }) => (username === 'boss' ? admin : null),
    findById: async (id) => (id === admin._id ? admin : null),
  },
}));

let agent;
beforeAll(async () => {
  const { createApp } = await import('../src/app.js');
  agent = request.agent(createApp());
  await agent.post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
});

const goodSettings = {
  venueName: 'Test Venue',
  venueAddress: '12 Court St., Manila',
  contactNumber: '0917 000 0000',
  facebookPage: 'facebook.com/testvenue',
  bookingLink: 'testvenue.example/book',
  openHour: 6,
  closeHour: 22,
  peakStartHour: 17,
  peakEndHour: 22,
};

describe('settings validation', () => {
  it('rejects closing before opening', async () => {
    const res = await agent.put('/api/settings').send({ ...goodSettings, openHour: 22, closeHour: 6 });
    expect(res.status).toBe(400);
    expect(res.body.errors.some((e) => e.path.includes('closeHour'))).toBe(true);
  });

  it('rejects peak end before peak start', async () => {
    const res = await agent.put('/api/settings').send({ ...goodSettings, peakStartHour: 20, peakEndHour: 18 });
    expect(res.status).toBe(400);
    expect(res.body.errors.some((e) => e.path.includes('peakEndHour'))).toBe(true);
  });

  it('rejects fractional or out-of-range hours and an empty venue name', async () => {
    expect((await agent.put('/api/settings').send({ ...goodSettings, openHour: 6.5 })).status).toBe(400);
    expect((await agent.put('/api/settings').send({ ...goodSettings, closeHour: 25 })).status).toBe(400);
    expect((await agent.put('/api/settings').send({ ...goodSettings, venueName: '  ' })).status).toBe(400);
  });

  it('requires every business detail, trimmed and at most 120 characters', async () => {
    for (const field of ['venueAddress', 'contactNumber', 'facebookPage', 'bookingLink']) {
      const blank = await agent.put('/api/settings').send({ ...goodSettings, [field]: '   ' });
      expect(blank.status).toBe(400);
      expect(blank.body.errors.some((e) => e.path.includes(field))).toBe(true);
      const missing = { ...goodSettings };
      delete missing[field];
      expect((await agent.put('/api/settings').send(missing)).status).toBe(400);
      expect((await agent.put('/api/settings').send({ ...goodSettings, [field]: 'x'.repeat(121) })).status).toBe(400);
    }
  });
});

describe('customer validation', () => {
  it('requires a name and a contact number', async () => {
    const res = await agent.post('/api/customers').send({ fullName: '', contactNumber: '' });
    expect(res.status).toBe(400);
    const paths = res.body.errors.map((e) => e.path);
    expect(paths).toContain('body.fullName');
    expect(paths).toContain('body.contactNumber');
  });

  it('rejects a malformed email', async () => {
    const res = await agent.post('/api/customers').send({ fullName: 'Ana', contactNumber: '0917', email: 'not-an-email' });
    expect(res.status).toBe(400);
  });

  it('rejects an oversized page limit and a bad id', async () => {
    expect((await agent.get('/api/customers?limit=500')).status).toBe(400);
    expect((await agent.get('/api/customers/not-an-id')).status).toBe(400);
  });
});

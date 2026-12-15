// Database tests for the double-booking guard. They start a temporary in-memory MongoDB, so the
// first run downloads a MongoDB binary (needs internet once). Run with: npm run test:db
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Slot from '../src/models/Slot.js';
import { reserveSlots, releaseSlots, newId } from '../src/services/slotService.js';

let mongod;
const court = new mongoose.Types.ObjectId();
const date = '2026-12-20';
const rates = (from, to) => Array.from({ length: to - from }, (_, i) => ({ hour: from + i, rate: 300 }));

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Slot.init(); // build the unique partial index
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

beforeEach(async () => {
  await Slot.deleteMany({});
});

describe('reserveSlots', () => {
  it('books a free range', async () => {
    await reserveSlots({ reservationId: newId(), courtId: court, date, rates: rates(18, 20) });
    expect(await Slot.countDocuments({ isActive: true })).toBe(2);
  });

  it('rejects the same court, date and hour with 409', async () => {
    await reserveSlots({ reservationId: newId(), courtId: court, date, rates: rates(18, 19) });
    await expect(
      reserveSlots({ reservationId: newId(), courtId: court, date, rates: rates(18, 19) }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('allows the same hour on a different court', async () => {
    await reserveSlots({ reservationId: newId(), courtId: court, date, rates: rates(18, 19) });
    await reserveSlots({ reservationId: newId(), courtId: new mongoose.Types.ObjectId(), date, rates: rates(18, 19) });
    expect(await Slot.countDocuments({})).toBe(2);
  });

  it('leaves no partial slots when one hour of a range is taken', async () => {
    await reserveSlots({ reservationId: newId(), courtId: court, date, rates: rates(19, 20) });
    await expect(
      reserveSlots({ reservationId: newId(), courtId: court, date, rates: rates(18, 21) }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await Slot.countDocuments({})).toBe(1); // only the original 19:00 slot remains
  });

  it('frees the hours after a cancel so they can be rebooked', async () => {
    const first = newId();
    await reserveSlots({ reservationId: first, courtId: court, date, rates: rates(18, 19) });
    await releaseSlots(first);
    await reserveSlots({ reservationId: newId(), courtId: court, date, rates: rates(18, 19) });
    expect(await Slot.countDocuments({ isActive: true })).toBe(1);
    expect(await Slot.countDocuments({ isActive: false })).toBe(1);
  });

  it('survives two simultaneous requests for the same hour', async () => {
    const attempt = () => reserveSlots({ reservationId: newId(), courtId: court, date, rates: rates(18, 19) });
    const results = await Promise.allSettled([attempt(), attempt()]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(await Slot.countDocuments({ isActive: true })).toBe(1);
  });
});

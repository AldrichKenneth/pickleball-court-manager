// Pure logic tests: no database needed.
import { describe, it, expect } from 'vitest';
import { isValidDateString, manilaNow, isSlotInPast, addDays } from '../src/lib/dates.js';
import { rateForHour, ratesForRange } from '../src/lib/pricing.js';

describe('dates (Manila time)', () => {
  it('accepts real dates and rejects fake ones', () => {
    expect(isValidDateString('2026-12-15')).toBe(true);
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('12/15/2026')).toBe(false);
  });

  it('converts a UTC instant to the Manila date and hour', () => {
    // 2026-12-15 17:30 UTC is 2026-12-16 01:30 in Manila (UTC+8)
    expect(manilaNow(new Date('2026-12-15T17:30:00Z'))).toEqual({ date: '2026-12-16', hour: 1 });
    expect(manilaNow(new Date('2026-12-15T00:00:00Z'))).toEqual({ date: '2026-12-15', hour: 8 });
  });

  it('knows which slots are in the past', () => {
    const now = new Date('2026-12-15T10:15:00Z'); // 18:15 in Manila
    expect(isSlotInPast('2026-12-14', 20, now)).toBe(true);
    expect(isSlotInPast('2026-12-15', 17, now)).toBe(true);
    expect(isSlotInPast('2026-12-15', 18, now)).toBe(false); // the current hour is still bookable
    expect(isSlotInPast('2026-12-16', 6, now)).toBe(false);
  });

  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('pricing', () => {
  const settings = { peakStartHour: 17, peakEndHour: 22 };
  const court = { offPeakRate: 300, peakRate: 400 };

  it('uses the peak rate only inside peak hours', () => {
    expect(rateForHour(court, settings, 16)).toBe(300);
    expect(rateForHour(court, settings, 17)).toBe(400);
    expect(rateForHour(court, settings, 21)).toBe(400);
  });

  it('prices a range that crosses the peak boundary', () => {
    const rates = ratesForRange(court, settings, 16, 19);
    expect(rates).toEqual([
      { hour: 16, rate: 300 },
      { hour: 17, rate: 400 },
      { hour: 18, rate: 400 },
    ]);
    expect(rates.reduce((sum, r) => sum + r.rate, 0)).toBe(1100);
  });
});

import Slot from '../src/models/Slot.js';
import Court from '../src/models/Court.js';
import Reservation from '../src/models/Reservation.js';

describe('model definitions', () => {
  it('slots carry the unique partial index that prevents double-booking', () => {
    const idx = Slot.schema.indexes().find(([keys]) => keys.court === 1 && keys.date === 1 && keys.hour === 1);
    expect(idx).toBeTruthy();
    expect(idx[1].unique).toBe(true);
    expect(idx[1].partialFilterExpression).toEqual({ isActive: true });
  });

  it('courts reject fractional pesos', async () => {
    const bad = await new Court({ name: 'X', offPeakRate: 300.5, peakRate: 400 }).validate().catch((e) => e);
    expect(bad.errors.offPeakRate).toBeTruthy();
    await expect(new Court({ name: 'X', offPeakRate: 300, peakRate: 400 }).validate()).resolves.toBeUndefined();
  });

  it('reservations require a code, customer, court and date', async () => {
    const err = await new Reservation({}).validate().catch((e) => e);
    for (const f of ['reservationCode', 'customer', 'court', 'date', 'totalAmount']) {
      expect(err.errors[f]).toBeTruthy();
    }
  });
});

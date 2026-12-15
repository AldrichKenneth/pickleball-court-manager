// Booking, schedule and walk-in rules that need no database.
import { describe, it, expect } from 'vitest';
import { formatCode, nextNumber, validateBookingWindow } from '../src/services/bookingService.js';
import { availabilityForCourt, buildDay, pickWalkInCourt } from '../src/services/scheduleService.js';
import { paymentStatusFor } from '../src/lib/payments.js';
import { hourLabel } from '../src/lib/dates.js';

const settings = { venueName: 'V', openHour: 6, closeHour: 22, peakStartHour: 17, peakEndHour: 22 };
const active = { _id: 'c1', name: 'Court 1', type: 'outdoor', status: 'active', offPeakRate: 300, peakRate: 450 };
const maint = { _id: 'c2', name: 'Court 2', type: 'indoor', status: 'maintenance', offPeakRate: 400, peakRate: 500 };
// 2026-12-15 10:15 UTC is 6:15 PM in Manila
const now = new Date('2026-12-15T10:15:00Z');

describe('hour labels', () => {
  it('formats 12-hour labels', () => {
    expect([0, 6, 12, 13, 21, 24].map(hourLabel)).toEqual(['12 AM', '6 AM', '12 PM', '1 PM', '9 PM', '12 AM']);
  });
});

describe('payment status', () => {
  it('moves unpaid -> partial -> paid', () => {
    expect(paymentStatusFor(900, 0)).toBe('unpaid');
    expect(paymentStatusFor(900, 300)).toBe('partial');
    expect(paymentStatusFor(900, 900)).toBe('paid');
    expect(paymentStatusFor(0, 0)).toBe('paid');
  });
});

describe('reservation codes', () => {
  it('formats PB-YYYYMMDD-NNN with the play date', () => {
    expect(formatCode('2026-12-16', 1)).toBe('PB-20261216-001');
    expect(formatCode('2026-12-16', 42)).toBe('PB-20261216-042');
  });
  it('counts on from the last code of the day', () => {
    expect(nextNumber(undefined)).toBe(1);
    expect(nextNumber('PB-20261216-009')).toBe(10);
  });
});

describe('validateBookingWindow', () => {
  const base = { court: active, settings, date: '2026-12-16', startHour: 18, endHour: 20, nowDate: now };

  it('accepts a normal future booking', () => {
    expect(() => validateBookingWindow(base)).not.toThrow();
  });
  it('rejects a court under maintenance (400)', () => {
    expect(() => validateBookingWindow({ ...base, court: maint })).toThrowError(/maintenance/);
  });
  it('rejects bookings outside opening hours (400)', () => {
    expect(() => validateBookingWindow({ ...base, startHour: 5, endHour: 7 })).toThrowError(/between 6 AM and 10 PM/);
    expect(() => validateBookingWindow({ ...base, startHour: 21, endHour: 23 })).toThrowError(/between 6 AM and 10 PM/);
    expect(() => validateBookingWindow({ ...base, startHour: 21, endHour: 22 })).not.toThrow(); // last slot is allowed
  });
  it('rejects hours that already started, but allows the current hour (400)', () => {
    expect(() => validateBookingWindow({ ...base, date: '2026-12-15', startHour: 17, endHour: 18 })).toThrowError(/already started/);
    expect(() => validateBookingWindow({ ...base, date: '2026-12-15', startHour: 18, endHour: 19 })).not.toThrow();
    expect(() => validateBookingWindow({ ...base, date: '2026-12-14', startHour: 20, endHour: 21 })).toThrowError(/already started/);
  });
  it('errors carry status 400', () => {
    try {
      validateBookingWindow({ ...base, court: maint });
    } catch (e) {
      expect(e.status).toBe(400);
    }
  });
});

describe('buildDay', () => {
  const slots = [
    { court: 'c1', hour: 8, reservation: 'r1' }, // booked in the past
    { court: 'c1', hour: 19, reservation: 'r2' },
    { court: 'c1', hour: 20, reservation: 'r2' },
  ];
  const reservations = [
    { _id: 'r1', reservationCode: 'PB-20261215-001', customer: { fullName: 'Mark Reyes' }, startHour: 8, endHour: 9, hours: 1, totalAmount: 300, amountPaid: 300, paymentStatus: 'paid', status: 'completed' },
    { _id: 'r2', reservationCode: 'PB-20261215-002', customer: { fullName: 'Anna Lim' }, startHour: 19, endHour: 21, hours: 2, totalAmount: 900, amountPaid: 0, paymentStatus: 'unpaid', status: 'reserved' },
  ];
  const day = buildDay({ date: '2026-12-15', settings, courts: [active, maint], slots, reservations, nowDate: now });
  const c1 = day.courts[0];
  const cell = (court, h) => court.hours.find((c) => c.hour === h);

  it('covers every open hour (6 AM to 9 PM)', () => {
    expect(c1.hours.map((c) => c.hour)).toEqual(Array.from({ length: 16 }, (_, i) => 6 + i));
  });
  it('reports the Manila clock', () => {
    expect(day.now).toEqual({ date: '2026-12-15', hour: 18 });
  });
  it('marks earlier hours past, the current and later hours available', () => {
    expect(cell(c1, 7).state).toBe('past');
    expect(cell(c1, 17).state).toBe('past');
    expect(cell(c1, 18).state).toBe('available');
    expect(cell(c1, 21).state).toBe('available');
  });
  it('shows bookings with their summary, even in the past', () => {
    expect(cell(c1, 8).state).toBe('booked');
    expect(cell(c1, 8).reservation).toMatchObject({ customerName: 'Mark Reyes', status: 'completed' });
    expect(cell(c1, 19).reservation).toMatchObject({ customerName: 'Anna Lim', paymentStatus: 'unpaid', startHour: 19, endHour: 21 });
    expect(cell(c1, 20).reservation._id).toBe('r2');
  });
  it('uses peak and off-peak rates per hour', () => {
    expect(cell(c1, 16).rate).toBe(300);
    expect(cell(c1, 17).rate).toBe(450);
  });
  it('marks a maintenance court in every hour', () => {
    expect(day.courts[1].hours.every((c) => c.state === 'maintenance')).toBe(true);
  });
  it('lists free hours and unbroken ranges for a court', () => {
    const { freeHours, ranges } = availabilityForCourt(c1);
    expect(freeHours.map((f) => f.hour)).toEqual([18, 21]);
    expect(freeHours[0]).toEqual({ hour: 18, rate: 450 });
    expect(ranges).toEqual([{ startHour: 18, endHour: 19 }, { startHour: 21, endHour: 22 }]);
  });
  it('merges consecutive free hours into one range', () => {
    const open = buildDay({ date: '2026-12-16', settings, courts: [active], slots: [], reservations: [], nowDate: now });
    expect(availabilityForCourt(open.courts[0]).ranges).toEqual([{ startHour: 6, endHour: 22 }]);
  });
});

describe('walk-in court choice', () => {
  const mk = (courts, slots, at) =>
    buildDay({ date: '2026-12-15', settings, courts, slots, reservations: [], nowDate: at });

  it('picks the first free active court for the current hour', () => {
    const day = mk([maint, active], [], now);
    const pick = pickWalkInCourt(day);
    expect(pick.court.name).toBe('Court 1'); // the maintenance court is skipped
    expect(pick.hour).toBe(18);
  });
  it('skips a court that is busy right now', () => {
    const second = { ...active, _id: 'c3', name: 'Court 3' };
    const day = mk([active, second], [{ court: 'c1', hour: 18, reservation: 'rx' }], now);
    expect(pickWalkInCourt(day).court.name).toBe('Court 3');
  });
  it('reports when every court is busy', () => {
    const day = mk([active], [{ court: 'c1', hour: 18, reservation: 'rx' }], now);
    expect(pickWalkInCourt(day)).toMatchObject({ reason: 'full', hour: 18 });
  });
  it('reports when the venue is closed', () => {
    const lateNight = new Date('2026-12-15T15:30:00Z'); // 11:30 PM Manila
    expect(pickWalkInCourt(mk([active], [], lateNight))).toMatchObject({ reason: 'closed' });
    const earlyMorning = new Date('2026-12-14T21:00:00Z'); // 5:00 AM on the 15th
    expect(pickWalkInCourt(mk([active], [], earlyMorning))).toMatchObject({ reason: 'closed' });
  });
});

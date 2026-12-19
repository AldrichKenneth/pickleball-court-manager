// The rule behind "you cannot shorten the opening hours while bookings would be left outside them" (no database).
import { describe, it, expect } from 'vitest';
import { findOutsideHours, outsideHoursMessage, shortDate } from '../src/services/settingsService.js';

const today = '2026-12-19';
const res = (id, over = {}) => ({ _id: id, reservationCode: `PB-${id}`, date: '2026-12-20', startHour: 6, endHour: 8, status: 'reserved', customer: { fullName: 'Maria Santos' }, ...over });
const slot = (reservation, hour, over = {}) => ({ reservation, date: '2026-12-20', hour, isActive: true, ...over });
const base = { openHour: 8, closeHour: 22, today, nowHour: 10 };

describe('findOutsideHours', () => {
  it('finds a future booking that starts before the new opening time, once even if two of its hours are outside', () => {
    const out = findOutsideHours({ ...base, reservations: [res('a')], slots: [slot('a', 6), slot('a', 7)] });
    expect(out).toEqual([{ code: 'PB-a', date: '2026-12-20', startHour: 6, endHour: 8, customerName: 'Maria Santos' }]);
  });

  it('finds a booking past the new closing time (closeHour 24 reaches the end of the day)', () => {
    const r = res('b', { startHour: 21, endHour: 23 });
    expect(findOutsideHours({ ...base, closeHour: 22, reservations: [r], slots: [slot('b', 21), slot('b', 22)] })).toHaveLength(1);
    expect(findOutsideHours({ ...base, closeHour: 24, reservations: [r], slots: [slot('b', 21), slot('b', 22)] })).toEqual([]);
  });

  it('ignores bookings fully inside the new hours', () => {
    expect(findOutsideHours({ ...base, reservations: [res('c', { startHour: 8, endHour: 10 })], slots: [slot('c', 8), slot('c', 9)] })).toEqual([]);
  });

  it('ignores completed, no-show and cancelled bookings and inactive slots', () => {
    const reservations = [res('d', { status: 'completed' }), res('e', { status: 'no_show' }), res('f', { status: 'cancelled' }), res('g')];
    const slots = [slot('d', 6), slot('e', 6), slot('f', 6), slot('g', 6, { isActive: false })];
    expect(findOutsideHours({ ...base, reservations, slots })).toEqual([]);
  });

  it('ignores days that are over, and hours already gone today, but not the hour that is on now or later today', () => {
    const reservations = [res('h'), res('i'), res('j')];
    const slots = [
      slot('h', 6, { date: '2026-12-18' }), // yesterday
      slot('i', 6, { date: today }), // earlier today (before now = 10)
      slot('j', 22, { date: today }), // tonight, past closing
    ];
    const out = findOutsideHours({ ...base, reservations, slots });
    expect(out.map((b) => b.code)).toEqual(['PB-j']);
    expect(findOutsideHours({ ...base, nowHour: 22, reservations, slots }).map((b) => b.code)).toEqual(['PB-j']);
    expect(findOutsideHours({ ...base, nowHour: 23, reservations, slots })).toEqual([]);
  });

  it('skips a slot whose reservation was not loaded', () => {
    expect(findOutsideHours({ ...base, reservations: [], slots: [slot('x', 6)] })).toEqual([]);
  });

  it('sorts by date, then start hour', () => {
    const reservations = [res('k', { date: '2026-12-21' }), res('l', { startHour: 7, endHour: 8 }), res('m', { startHour: 6, endHour: 7 })];
    const slots = [slot('k', 6, { date: '2026-12-21' }), slot('l', 7), slot('m', 6)];
    expect(findOutsideHours({ ...base, reservations, slots }).map((b) => b.code)).toEqual(['PB-m', 'PB-l', 'PB-k']);
  });

  it('calls a booking with no customer record "Unknown customer"', () => {
    const out = findOutsideHours({ ...base, reservations: [res('n', { customer: null })], slots: [slot('n', 6)] });
    expect(out[0].customerName).toBe('Unknown customer');
  });
});

describe('outsideHoursMessage', () => {
  const b = (i) => ({ code: `PB-20261220-00${i}`, date: '2026-12-20', startHour: 6, endHour: 8, customerName: `Guest ${i}` });

  it('names one booking and says what to do', () => {
    const msg = outsideHoursMessage({ bookings: [b(1)], openHour: 8, closeHour: 22 });
    expect(msg).toContain('1 upcoming booking falls outside 8 AM to 10 PM');
    expect(msg).toContain('• PB-20261220-001: Sun 20 Dec, 6 AM to 8 AM, Guest 1');
    expect(msg).toContain('Move or cancel them first, or choose wider hours.');
    expect(msg).not.toContain('more');
  });

  it('names the first five and counts the rest', () => {
    const msg = outsideHoursMessage({ bookings: [1, 2, 3, 4, 5, 6, 7].map(b), openHour: 8, closeHour: 24 });
    expect(msg).toContain('7 upcoming bookings fall outside 8 AM to 12 AM');
    expect(msg).toContain('Guest 5');
    expect(msg).not.toContain('Guest 6');
    expect(msg).toContain('…and 2 more.');
  });
});

describe('shortDate', () => {
  it('writes the weekday, day and month', () => {
    expect(shortDate('2026-12-20')).toBe('Sun 20 Dec');
    expect(shortDate('2027-01-01')).toBe('Fri 1 Jan');
  });
});

// The load-test data, the timing report and the reset helpers: everything that needs no database.
import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import Reservation from '../src/models/Reservation.js';
import Slot from '../src/models/Slot.js';
import Customer from '../src/models/Customer.js';
import Court from '../src/models/Court.js';
import { insertPlanInBatches, LOAD_DAYS_AHEAD, LOAD_SETTINGS, loadSpan, makeLoadCourts, makeLoadCustomers, planLoad } from '../src/scripts/loadData.js';
import { formatTimings, median, screensToTime, verdictFor } from '../src/scripts/loadCheck.js';
import { describeCounts, wipeActivity } from '../src/scripts/resetData.js';
import { DEMO_ADDONS, planDemoWeek, DEMO_CUSTOMERS } from '../src/scripts/demoData.js';

const NOW = new Date('2026-12-20T14:30:00+08:00'); // mid-afternoon: some of today has been played, some is still to come
const TODAY = '2026-12-20';
const newId = () => new mongoose.Types.ObjectId();
const courts = makeLoadCourts(4).map((c) => ({ ...c, _id: newId(), status: 'active' }));
const customers = makeLoadCustomers(120).map((c) => ({ ...c, _id: newId() }));
const walkIn = { _id: newId(), fullName: 'Walk-in guest' };
const addons = DEMO_ADDONS.map((a) => ({ _id: newId(), ...a }));
const plan = () => planLoad({ now: NOW, courts, customers, addons, settings: LOAD_SETTINGS, days: 10, walkIn });
const perDate = (p) => { const m = new Map(); for (const r of p) m.set(r.date, (m.get(r.date) ?? 0) + 1); return m; };
const live = (r) => r.payments.filter((x) => !x.voidedAt).reduce((s, x) => s + x.amount, 0);

describe('makeLoadCustomers and makeLoadCourts', () => {
  it('make the same data every time', () => {
    expect(makeLoadCustomers(50)).toEqual(makeLoadCustomers(50));
    expect(makeLoadCourts(12)).toEqual(makeLoadCourts(12));
  });
  it('give customers valid names and Philippine mobile numbers that fit the form limits', () => {
    const list = makeLoadCustomers(2000);
    expect(list).toHaveLength(2000);
    for (const c of list) {
      expect(c.fullName.length).toBeGreaterThan(3);
      expect(c.fullName.length).toBeLessThanOrEqual(80);
      expect(c.contactNumber).toMatch(/^09\d{9}$/);
      expect(c.notes === undefined || c.notes.length <= 120).toBe(true);
    }
    expect(new Set(list.map((c) => c.contactNumber)).size).toBeGreaterThan(1990); // numbers are almost all different
  });
  it('lays out courts in order, two thirds outdoor, indoor a little dearer, all with whole-peso rates', () => {
    const list = makeLoadCourts(12);
    expect(list.map((c) => c.name)).toEqual(Array.from({ length: 12 }, (_, i) => `Court ${i + 1}`));
    expect(list.map((c) => c.sortOrder)).toEqual([...Array(12).keys()]);
    expect(list.filter((c) => c.type === 'outdoor')).toHaveLength(8);
    for (const c of list) {
      expect(Number.isInteger(c.offPeakRate) && Number.isInteger(c.peakRate)).toBe(true);
      expect(c.peakRate).toBeGreaterThan(c.offPeakRate);
    }
    expect(makeLoadCourts(1)).toHaveLength(1);
  });
});

describe('planLoad', () => {
  it('is the same every time for the same inputs', () => {
    expect(JSON.stringify(plan())).toBe(JSON.stringify(plan()));
  });

  it('covers two weeks: ten days back, today, and three days ahead', () => {
    const dates = [...perDate(plan()).keys()].sort();
    expect(dates[0]).toBe(loadSpan(NOW, 10).first);
    expect(dates[0]).toBe('2026-12-10');
    expect(dates.at(-1)).toBe(loadSpan(NOW, 10).last);
    expect(dates.at(-1)).toBe('2026-12-23');
    expect(dates).toHaveLength(14);
    expect(LOAD_DAYS_AHEAD).toBe(3);
  });

  it('is a modest venue: a few dozen bookings a day, about a third of the court hours used', () => {
    const p = plan();
    const counts = perDate(p);
    const past = [...counts.entries()].filter(([date]) => date < TODAY);
    const avg = past.reduce((sum, [, n]) => sum + n, 0) / past.length;
    expect(avg).toBeGreaterThan(12);
    expect(avg).toBeLessThan(40);
    expect(p.length).toBeLessThan(450);
    const hoursUsed = p.filter((r) => r.date < TODAY && r.status !== 'cancelled').reduce((sum, r) => sum + r.hours, 0);
    const share = hoursUsed / (4 * 24 * past.length);
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.5);
  });

  it('is busy in the evening and nearly empty in the small hours', () => {
    const past = plan().filter((r) => r.date < TODAY);
    const evening = past.filter((r) => r.startHour >= 17 && r.startHour <= 22).length / past.length;
    const night = past.filter((r) => r.startHour >= 1 && r.startHour <= 4).length / past.length;
    expect(evening).toBeGreaterThan(0.4);
    expect(night).toBeLessThan(0.04);
    expect(past.some((r) => r.startHour === 0 || r.startHour >= 23)).toBe(true); // it is open all day, so there is some late-night play
  });

  it('never double-books a court hour, and stays inside the 24-hour day', () => {
    const seen = new Set();
    for (const r of plan()) {
      expect(r.startHour).toBeGreaterThanOrEqual(0);
      expect(r.endHour).toBeLessThanOrEqual(24);
      if (r.status === 'cancelled') continue;
      for (const s of r.slots) {
        const key = `${String(r.court._id)}|${r.date}|${s.hour}`;
        expect(seen.has(key), key).toBe(false);
        seen.add(key);
      }
    }
  });

  it('gives every booking a unique code that counts up within its day', () => {
    const p = plan();
    expect(new Set(p.map((x) => x.reservationCode)).size).toBe(p.length);
    for (const r of p) expect(r.reservationCode).toMatch(/^PB-\d{8}-\d{3,}$/);
  });

  it('has fewer bookings the further ahead a day is, because people have not booked yet', () => {
    const counts = perDate(plan());
    const past = [...counts.entries()].filter(([date]) => date < TODAY).map(([, n]) => n);
    const pastAvg = past.reduce((a, b) => a + b, 0) / past.length;
    const ahead = ['2026-12-21', '2026-12-22', '2026-12-23'].map((d) => counts.get(d) ?? 0);
    expect(ahead[2]).toBeLessThan(pastAvg * 0.6);
    expect(ahead[0]).toBeGreaterThan(ahead[2]);
    expect(ahead.every((n) => n > 0)).toBe(true);
  });

  it('never dates anything in the future: every payment and refund already happened', () => {
    for (const r of plan()) {
      for (const x of r.payments) {
        expect(x.paidAt.getTime(), r.reservationCode).toBeLessThanOrEqual(NOW.getTime());
        if (x.voidedAt) expect(x.voidedAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
        expect(x.amount).toBeGreaterThan(0);
      }
      expect(live(r)).toBeLessThanOrEqual(r.totalAmount);
    }
  });

  it('takes prepayments when the booking is made, in the days before the game, not on the day it is played', () => {
    const early = plan().filter((r) => r.date > TODAY && r.payments.length > 0);
    expect(early.length).toBeGreaterThan(0);
    for (const r of early) {
      for (const x of r.payments) {
        expect(x.paidAt.getTime()).toBeGreaterThan(NOW.getTime() - 8 * 86_400_000); // within about a week of now
      }
    }
  });

  it('mostly gets paid: nearly every played booking is settled, with a few part-paid and a few owing', () => {
    const played = plan().filter((r) => r.date < TODAY && r.status === 'completed');
    const full = played.filter((r) => live(r) === r.totalAmount).length / played.length;
    const none = played.filter((r) => live(r) === 0).length / played.length;
    expect(full).toBeGreaterThan(0.8);
    expect(none).toBeGreaterThan(0.005);
    expect(none).toBeLessThan(0.1);
    expect(played.some((r) => live(r) > 0 && live(r) < r.totalAmount)).toBe(true);
  });

  it('has realistic no-shows and cancellations, not a tenth of the diary each', () => {
    const past = plan().filter((r) => r.date < TODAY);
    const noShow = past.filter((r) => r.status === 'no_show').length / past.length;
    const cancelled = past.filter((r) => r.status === 'cancelled').length / past.length;
    expect(noShow).toBeLessThan(0.09);
    expect(cancelled).toBeLessThan(0.14);
    expect(noShow + cancelled).toBeGreaterThan(0.02);
  });

  it('puts about one booking in ten under Walk-in guest, and the rest on named customers', () => {
    const p = plan();
    const share = p.filter((r) => r.customer === walkIn).length / p.length;
    expect(share).toBeGreaterThan(0.04);
    expect(share).toBeLessThan(0.18);
    const without = planLoad({ now: NOW, courts, customers, addons, settings: LOAD_SETTINGS, days: 10 });
    expect(without.some((r) => r.customer === walkIn)).toBe(false);
  });

  it('makes a few regulars book far more often than the typical customer', () => {
    const counts = new Map();
    for (const r of plan()) {
      if (r.customer === walkIn) continue;
      counts.set(String(r.customer._id), (counts.get(String(r.customer._id)) ?? 0) + 1);
    }
    const sorted = [...counts.values()].sort((a, b) => b - a);
    const typical = sorted[Math.floor(sorted.length / 2)];
    expect(sorted[0]).toBeGreaterThanOrEqual(typical * 3);
  });

  it('still shows every money situation: paid, part-paid, owing, refund due, refunded, no-show', () => {
    const p = plan();
    expect(p.some((r) => r.status === 'completed' && live(r) === r.totalAmount)).toBe(true);
    expect(p.some((r) => r.status === 'completed' && live(r) > 0 && live(r) < r.totalAmount)).toBe(true);
    expect(p.some((r) => r.status === 'completed' && live(r) === 0)).toBe(true);
    expect(p.some((r) => r.status === 'cancelled' && live(r) > 0)).toBe(true);
    expect(p.some((r) => r.payments.some((x) => x.voidedAt))).toBe(true);
    expect(p.some((r) => r.status === 'no_show')).toBe(true);
  });

  it('scales up for a stress test: more courts and days give far more bookings', () => {
    const big = planLoad({
      now: NOW,
      courts: makeLoadCourts(12).map((c) => ({ ...c, _id: newId(), status: 'active' })),
      customers,
      addons,
      settings: LOAD_SETTINGS,
      days: 120,
      walkIn,
    });
    expect(big.length).toBeGreaterThan(plan().length * 10);
  });
});

describe('the demo week is unchanged by the new options', () => {
  it('still makes about 65 bookings for the default week', () => {
    const settings = { openHour: 6, closeHour: 22, peakStartHour: 17, peakEndHour: 22 };
    const demoCourts = [1, 2, 3].map((i) => ({ _id: `d${i}`, name: `Court ${i}`, status: 'active', offPeakRate: 300, peakRate: 400 }));
    const demoCustomers = DEMO_CUSTOMERS.map((c, i) => ({ _id: `e${i}`, ...c }));
    const week = planDemoWeek({ now: new Date('2026-12-16T05:30:00Z'), courts: demoCourts, customers: demoCustomers, addons, settings });
    expect(week.length).toBeGreaterThan(40);
    expect(week.length).toBeLessThan(90);
  });
});

describe('insertPlanInBatches', () => {
  // Records what would be written, so we can check the shapes without a database.
  const recorder = () => {
    const calls = [];
    return { calls, model: (name) => ({ insertMany: async (docs) => { calls.push({ name, docs }); return docs; } }) };
  };

  it('writes in batches, hours before bookings, and reports progress', async () => {
    const { calls, model } = recorder();
    const big = planLoad({ now: NOW, courts: makeLoadCourts(12).map((c) => ({ ...c, _id: newId(), status: 'active' })), customers, addons, settings: LOAD_SETTINGS, days: 30, walkIn });
    const total = big.length;
    expect(total).toBeGreaterThan(1200); // enough for several batches of 500
    const progress = [];
    const n = await insertPlanInBatches({ plan: big, models: { Reservation: model('Reservation'), Slot: model('Slot') }, createdBy: newId(), batchSize: 500, onProgress: (d, t) => progress.push([d, t]) });
    const batches = Math.ceil(total / 500);
    expect(n).toBe(total);
    expect(progress).toEqual(Array.from({ length: batches }, (_, i) => [Math.min((i + 1) * 500, total), total]));
    expect(calls.map((c) => c.name)).toEqual(Array.from({ length: batches }, () => ['Slot', 'Reservation']).flat());
    expect(calls.filter((c) => c.name === 'Reservation').reduce((sum, c) => sum + c.docs.length, 0)).toBe(total);
  });

  it('writes records the real schemas accept, with money that adds up and hours that point at their booking', async () => {
    const { calls, model } = recorder();
    const p = plan();
    await insertPlanInBatches({ plan: p, models: { Reservation: model('Reservation'), Slot: model('Slot') }, createdBy: newId() });
    const reservations = calls.filter((c) => c.name === 'Reservation').flatMap((c) => c.docs);
    const slots = calls.filter((c) => c.name === 'Slot').flatMap((c) => c.docs);
    const ids = new Set(reservations.map((r) => String(r._id)));
    expect(ids.size).toBe(p.length);
    for (const s of slots) {
      expect(ids.has(String(s.reservation))).toBe(true);
      await new Slot(s).validate();
    }
    let cancelled = 0;
    for (const r of reservations) {
      const doc = new Reservation({ ...r, createdBy: newId() });
      await doc.validate(); // throws with the reason if the real schema would refuse this booking
      expect(doc.amountPaid).toBe(r.payments.filter((x) => !x.voidedAt).reduce((s, x) => s + x.amount, 0));
      expect(doc.payments.every((x) => x._id)).toBe(true); // so a payment can be voided later
      if (r.status === 'cancelled') cancelled += 1;
      const mine = slots.filter((s) => String(s.reservation) === String(r._id));
      expect(mine).toHaveLength(r.hours);
      expect(mine.every((s) => s.isActive === (r.status !== 'cancelled'))).toBe(true);
    }
    expect(cancelled).toBeGreaterThan(0);
  });

  it('accepts a customer and court as the importer creates them', async () => {
    for (const c of makeLoadCustomers(100)) await new Customer(c).validate();
    for (const c of makeLoadCourts(12)) await new Court(c).validate();
  });
});

describe('the timing report', () => {
  it('calls under 0.3 s fast, under 1 s ok, and slower than that SLOW', () => {
    expect([0, 299].map(verdictFor)).toEqual(['fast', 'fast']);
    expect([300, 999].map(verdictFor)).toEqual(['ok', 'ok']);
    expect([1000, 5000].map(verdictFor)).toEqual(['SLOW', 'SLOW']);
  });
  it('takes the middle of three timings', () => {
    expect(median([9, 1, 5])).toBe(5);
    expect(median([300])).toBe(300);
  });
  it('lists the busiest screens with valid, in-range dates', () => {
    const screens = screensToTime({ today: '2026-12-20', customerId: 'abc', days: 365, reservations: 30000 });
    expect(screens.length).toBeGreaterThanOrEqual(12);
    const yearly = screens.filter((s) => s.path.includes('groupBy=day') || s.path.includes('/utilization'));
    for (const s of yearly) {
      const from = /from=(\d{4}-\d{2}-\d{2})/.exec(s.path)[1];
      expect((Date.parse('2026-12-20') - Date.parse(from)) / 86400000).toBeLessThanOrEqual(365); // the report limit is 366 days
    }
    expect(screens.find((s) => s.label.includes('middle')).path).toContain('page=750');
    expect(screens.find((s) => s.label.includes('Busiest')).path).toContain('/customers/abc/reservations');
  });
  it('prints one aligned line per screen and shows an error status instead of a verdict', () => {
    const text = formatTimings([
      { label: 'Dashboard', status: 200, bytes: 900, ms: 42 },
      { label: 'CSV export, everything', status: 400, bytes: 120, ms: 15 },
      { label: 'Revenue report', status: 200, bytes: 20480, ms: 1500 },
    ]);
    const lines = text.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/Dashboard\s+42 ms\s+900 B\s+fast/);
    expect(lines[1]).toMatch(/HTTP 400/);
    expect(lines[2]).toMatch(/20 KB\s+SLOW/);
  });
});

describe('reset helpers', () => {
  it('wipeActivity clears bookings, hours, customers and the deletion log, and nothing else', async () => {
    const asked = [];
    const fake = (name, n) => ({ deleteMany: async (filter) => { asked.push([name, filter]); return { deletedCount: n }; } });
    const out = await wipeActivity({ Reservation: fake('Reservation', 10), Slot: fake('Slot', 14), Customer: fake('Customer', 5), DeletionLog: fake('DeletionLog', 2) });
    expect(out).toEqual({ reservations: 10, slots: 14, customers: 5, deletions: 2 });
    expect(asked.map((a) => a[0]).sort()).toEqual(['Customer', 'DeletionLog', 'Reservation', 'Slot']);
    expect(asked.every((a) => Object.keys(a[1]).length === 0)).toBe(true);
  });
  it('describes what goes and what stays', () => {
    const counts = { Reservation: 30000, Slot: 44000, Customer: 3000, DeletionLog: 4, User: 3, Court: 12, AddonItem: 2, Setting: 1 };
    const keep = describeCounts(counts, true);
    expect(keep.gone).toContain('30,000 bookings');
    expect(keep.gone).not.toContain('courts');
    expect(keep.kept).toContain('12 courts');
    const all = describeCounts(counts, false);
    expect(all.gone).toContain('12 courts');
    expect(all.gone).toContain('3 users');
    expect(all.kept).toBeNull();
  });
});

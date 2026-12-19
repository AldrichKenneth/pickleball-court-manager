// The demo week and the backup helpers: pure logic, no database.
import { describe, it, expect } from 'vitest';
import { planDemoWeek, DEMO_ADDONS, DEMO_BEHAVIOUR, DEMO_CUSTOMERS, makeRng } from '../src/scripts/demoData.js';
import { backupFolderName, dbNameFromUri, restoreCommand } from '../src/lib/backup.js';
import { addDays, manilaNow } from '../src/lib/dates.js';
import { summarizeMoney } from '../src/lib/payments.js';

const NOW = new Date('2026-12-16T05:30:00Z'); // Wed Dec 16, 1:30 PM Manila
const settings = { openHour: 6, closeHour: 22, peakStartHour: 17, peakEndHour: 22 };
const courts = [
  { _id: 'c1', name: 'Court 1', status: 'active', offPeakRate: 300, peakRate: 400 },
  { _id: 'c2', name: 'Court 2', status: 'active', offPeakRate: 300, peakRate: 400 },
  { _id: 'c3', name: 'Court 3', status: 'maintenance', offPeakRate: 400, peakRate: 500 },
];
const customers = DEMO_CUSTOMERS.map((c, i) => ({ _id: `u${i}`, ...c }));
const addons = DEMO_ADDONS.map((a, i) => ({ _id: `a${i}`, ...a }));
const plan = () => planDemoWeek({ now: NOW, courts, customers, addons, settings });
const live = (p) => p.payments.filter((x) => !x.voidedAt);
const paid = (p) => live(p).reduce((s, x) => s + x.amount, 0);

describe('planDemoWeek', () => {
  it('is the same every time for the same inputs', () => {
    expect(JSON.stringify(plan())).toBe(JSON.stringify(plan()));
  });
  it('covers 7 days back to 3 days ahead and skips courts in maintenance', () => {
    const p = plan();
    const dates = p.map((x) => x.date).sort();
    expect(dates[0] >= '2026-12-09').toBe(true);
    expect(dates.at(-1) <= '2026-12-19').toBe(true);
    expect(p.length).toBeGreaterThan(30);
    expect(p.some((x) => x.court._id === 'c3')).toBe(false);
  });
  it('never double-books an active hour on a court', () => {
    const seen = new Set();
    for (const r of plan().filter((x) => x.status !== 'cancelled')) {
      for (const s of r.slots) {
        const key = `${r.court._id}|${r.date}|${s.hour}`;
        expect(seen.has(key), key).toBe(false);
        seen.add(key);
      }
    }
  });
  it('keeps every booking inside opening hours with whole-peso, peak-aware prices', () => {
    for (const r of plan()) {
      expect(r.startHour).toBeGreaterThanOrEqual(settings.openHour);
      expect(r.endHour).toBeLessThanOrEqual(settings.closeHour);
      expect(r.hours).toBe(r.endHour - r.startHour);
      expect(r.slots).toHaveLength(r.hours);
      r.slots.forEach((s) => expect(s.rate).toBe(s.hour >= 17 ? 400 : 300));
      const addOnSum = r.addOns.reduce((s, a) => s + a.qty * a.unitPrice, 0);
      expect(r.totalAmount).toBe(r.slots.reduce((s, x) => s + x.rate, 0) + addOnSum);
      expect(Number.isInteger(r.totalAmount)).toBe(true);
    }
  });
  it('payments never exceed the total, are never in the future and are whole pesos', () => {
    for (const r of plan()) {
      expect(paid(r)).toBeLessThanOrEqual(r.totalAmount);
      for (const x of r.payments) {
        expect(Number.isInteger(x.amount) && x.amount > 0).toBe(true);
        expect(x.paidAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
        if (x.voidedAt) expect(x.voidedAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
      }
    }
  });
  it('status matches the clock: nothing in the future is completed, nothing finished is still reserved', () => {
    const cur = manilaNow(NOW);
    for (const r of plan()) {
      if (r.date > cur.date || (r.date === cur.date && r.startHour > cur.hour)) expect(['reserved', 'cancelled']).toContain(r.status);
      if (r.date < cur.date) expect(r.status).not.toBe('reserved');
    }
  });
  it('has every kind of booking: each status, add-ons, partial, unpaid, refund due, refunded, overdue', () => {
    const p = plan();
    for (const status of ['reserved', 'completed', 'no_show', 'cancelled']) expect(p.some((r) => r.status === status), status).toBe(true);
    expect(p.some((r) => r.addOns.length > 0)).toBe(true);
    const active = p.filter((r) => r.status !== 'cancelled');
    expect(active.some((r) => paid(r) > 0 && paid(r) < r.totalAmount)).toBe(true); // partial
    expect(active.some((r) => paid(r) === 0)).toBe(true); // unpaid
    expect(active.some((r) => paid(r) === r.totalAmount)).toBe(true); // paid
    expect(p.some((r) => r.status === 'cancelled' && paid(r) > 0)).toBe(true); // refund due
    expect(p.some((r) => r.payments.some((x) => x.voidedAt && x.voidReason))).toBe(true); // refunded
    expect(p.some((r) => r.status === 'completed' && r.date < '2026-12-16' && paid(r) < r.totalAmount)).toBe(true); // overdue
  });
  it('gives each reservation a unique code that matches its play date', () => {
    const codes = plan().map((r) => r.reservationCode);
    expect(new Set(codes).size).toBe(codes.length);
    for (const r of plan()) expect(r.reservationCode.startsWith(`PB-${r.date.replaceAll('-', '')}-`)).toBe(true);
  });
  it('still guarantees the special cases when the dice are different', () => {
    for (const seed of [1, 2, 3, 42, 999]) {
      const p = planDemoWeek({ now: NOW, courts, customers, addons, settings, seed });
      expect(p.some((r) => r.status === 'cancelled' && paid(r) > 0), `refund due, seed ${seed}`).toBe(true);
      expect(p.some((r) => r.payments.some((x) => x.voidedAt)), `refunded, seed ${seed}`).toBe(true);
      for (const r of p) {
        expect(paid(r)).toBeLessThanOrEqual(r.totalAmount);
        expect(summarizeMoney({ slotTotal: 0, addOns: [], payments: r.payments }).amountPaid).toBe(paid(r));
      }
    }
  });
  it('works with no add-on catalog', () => {
    const p = planDemoWeek({ now: NOW, courts, customers, addons: [], settings });
    expect(p.every((r) => r.addOns.length === 0)).toBe(true);
  });
  it('builds valid payment times when the venue closes at midnight (endHour 24)', () => {
    const allDay = { openHour: 0, closeHour: 24, peakStartHour: 17, peakEndHour: 24 };
    let sawMidnightBooking = false;
    for (const seed of [undefined, 1, 2, 3, 42, 999]) {
      const p = planDemoWeek({ now: NOW, courts, customers, addons, settings: allDay, seed });
      for (const r of p) {
        if (r.endHour === 24) sawMidnightBooking = true;
        for (const x of r.payments) {
          expect(Number.isNaN(x.paidAt.getTime()), `${r.reservationCode} paidAt, seed ${seed}`).toBe(false);
          expect(x.paidAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
          if (x.voidedAt) expect(Number.isNaN(x.voidedAt.getTime())).toBe(false);
        }
      }
    }
    expect(sawMidnightBooking).toBe(true);
  });
  it('rolls over month ends', () => {
    const p = planDemoWeek({ now: new Date('2026-12-31T05:00:00Z'), courts, customers, addons, settings });
    expect(p.some((r) => r.date.startsWith('2027-01'))).toBe(true);
    expect(addDays('2026-12-31', 3)).toBe('2027-01-03');
  });
});

describe('makeRng', () => {
  it('repeats for a seed and stays in range', () => {
    const a = makeRng(5);
    const b = makeRng(5);
    for (let i = 0; i < 50; i += 1) {
      const n = a.int(2, 4);
      expect(n).toBe(b.int(2, 4));
      expect(n >= 2 && n <= 4).toBe(true);
    }
  });
});

describe('backup helpers', () => {
  it('names folders by Manila date and time', () => {
    expect(backupFolderName('pickleball_manager', new Date('2026-12-15T18:15:00Z'))).toBe('pickleball_manager-2026-12-16_0215');
    expect(backupFolderName('pb', new Date('2026-12-16T00:00:00Z'))).toBe('pb-2026-12-16_0800');
  });
  it('reads the database name from the connection string', () => {
    expect(dbNameFromUri('mongodb://127.0.0.1:27017/pickleball_manager')).toBe('pickleball_manager');
    expect(dbNameFromUri('mongodb://127.0.0.1:27017/pickleball_manager?retryWrites=true')).toBe('pickleball_manager');
    expect(dbNameFromUri('mongodb://127.0.0.1:27017')).toBeNull();
    expect(dbNameFromUri(undefined)).toBeNull();
  });
  it('builds a restore command that replaces the current data', () => {
    expect(restoreCommand('pb', 'C:\\x\\backups\\pb-1')).toBe('mongorestore --drop --nsInclude="pb.*" "C:\\x\\backups\\pb-1"');
  });
});

describe('planDemoWeek behaviour hooks', () => {
  // Today is Wed Dec 16, 1:30 PM Manila: days before are finished, later today is still to come.
  const run = (behaviour, extra = {}) => planDemoWeek({ now: NOW, courts, customers, addons, settings, behaviour, ...extra });
  const finished = (p) => p.date < '2026-12-16' || (p.date === '2026-12-16' && p.endHour <= 13);
  const upcoming = (p) => p.date > '2026-12-16' || (p.date === '2026-12-16' && p.startHour > 13);
  const busy = { perDay: { weekday: [6, 9], weekend: [6, 9] } }; // plenty of attempts, so every branch gets exercised

  it('gives the same plan whether no hooks, empty hooks or every default hook is passed', () => {
    const none = JSON.stringify(run(undefined, busy));
    expect(JSON.stringify(run({}, busy))).toBe(none);
    expect(JSON.stringify(run(DEMO_BEHAVIOUR, busy))).toBe(none);
    expect(JSON.stringify(run({ outcome: {}, payMix: {} }, busy))).toBe(none);
    expect(JSON.stringify(run(DEMO_BEHAVIOUR))).toBe(JSON.stringify(plan()));
  });

  it('exists() is asked once per attempt that fits, with the day offset, the hour and whether it is a weekend', () => {
    const calls = [];
    run({ exists: (rng, info) => (calls.push(info), true) }, { daysBack: 2, daysAhead: 1 });
    expect(calls.length).toBeGreaterThan(5);
    expect(new Set(calls.map((c) => c.offset))).toEqual(new Set([-2, -1, 0, 1]));
    expect(calls.every((c) => c.nowHour === 13)).toBe(true);
    for (const c of calls) {
      expect(c.startHour).toBeGreaterThanOrEqual(settings.openHour);
      expect(c.startHour).toBeLessThan(settings.closeHour);
      expect(c.weekend).toBe(false); // Dec 14 to 17 are Monday to Thursday
    }
    const weekendCalls = [];
    planDemoWeek({ now: new Date('2026-12-19T05:30:00Z'), courts, customers, addons, settings, daysBack: 1, daysAhead: 1, behaviour: { exists: (rng, info) => (weekendCalls.push(info), true) } });
    expect(weekendCalls.filter((c) => c.offset === 0).every((c) => c.weekend)).toBe(true); // Sat Dec 19
    expect(weekendCalls.filter((c) => c.offset === -1).every((c) => !c.weekend)).toBe(true); // Fri Dec 18
  });

  it('a booking that does not exist is left out and its hours stay free for a later attempt', () => {
    expect(run({ exists: () => false }, busy)).toEqual([]);
    // Every attempt is for 9 AM, 1 hour, three attempts per court per day: only one can land (the rest clash), so each court
    // and day has exactly one booking. Refusing the very first attempt must not use up the hour: the next attempt takes it.
    const nine = { startHour: () => 9, duration: () => 1 };
    const three = { perDay: { weekday: [3, 3], weekend: [3, 3] } };
    const baseline = run(nine, three);
    let calls = 0;
    const refusedOnce = run({ ...nine, exists: () => { calls += 1; return calls > 1; } }, three);
    expect(calls).toBeGreaterThan(1);
    expect(baseline.length).toBeGreaterThan(10);
    expect(refusedOnce.length).toBe(baseline.length);
    const seen = new Set();
    for (const r of refusedOnce.filter((x) => x.status !== 'cancelled')) {
      for (const sl of r.slots) {
        const key = `${r.court._id}|${r.date}|${sl.hour}`;
        expect(seen.has(key), key).toBe(false);
        seen.add(key);
      }
    }
  });

  it('startHour and duration decide when and how long', () => {
    const p = run({ startHour: () => 9, duration: () => 3 }, { perDay: { weekday: [1, 1], weekend: [1, 1] } });
    expect(p.length).toBeGreaterThan(0);
    for (const r of p) {
      expect([r.startHour, r.endHour, r.hours]).toEqual([9, 12, 3]);
    }
  });

  it('outcome decides how finished games end', () => {
    const allPlayed = run({ outcome: { completed: 1, noShow: 1 } }, busy).filter(finished);
    expect(allPlayed.length).toBeGreaterThan(20);
    expect(allPlayed.every((p) => p.status === 'completed' || p.status === 'cancelled' /* ensureScenarios adds one refund case */)).toBe(true);
    expect(allPlayed.filter((p) => p.status === 'cancelled').length).toBeLessThanOrEqual(2);
    const noneCompleted = run({ outcome: { completed: 0, noShow: 1 } }, busy).filter(finished);
    expect(noneCompleted.every((p) => p.status !== 'completed')).toBe(true);
    expect(noneCompleted.filter((p) => p.status === 'no_show').length).toBeGreaterThan(20);
    const allCancelled = run({ outcome: { completed: 0, noShow: 0 } }, busy).filter(finished);
    expect(allCancelled.filter((p) => p.status === 'cancelled').length).toBeGreaterThan(20);
  });

  it('futureCancel decides how many upcoming games stay reserved', () => {
    const stay = run({ futureCancel: 1 }, busy).filter(upcoming);
    expect(stay.length).toBeGreaterThan(20);
    expect(stay.filter((p) => p.status === 'cancelled').length).toBeLessThanOrEqual(2); // ensureScenarios may cancel one upcoming booking to show a refund
    const none = run({ futureCancel: 0 }, busy).filter(upcoming);
    expect(none.every((p) => p.status === 'cancelled')).toBe(true);
  });

  it('payMix decides how completed games are paid', () => {
    const everyonePays = run({ payMix: { full: 1, partial: 1 }, outcome: { completed: 1, noShow: 1 } }, busy).filter((p) => finished(p) && p.status === 'completed');
    expect(everyonePays.length).toBeGreaterThan(20);
    const fullyPaid = everyonePays.filter((p) => paid(p) === p.totalAmount);
    expect(fullyPaid.length).toBeGreaterThanOrEqual(everyonePays.length - 1); // ensureScenarios may leave one half-paid to show an overdue balance
    const nobody = run({ payMix: { full: 0, partial: 0 }, outcome: { completed: 1, noShow: 1 } }, busy).filter((p) => finished(p) && p.status === 'completed');
    expect(nobody.filter((p) => paid(p) === 0).length).toBeGreaterThanOrEqual(nobody.length - 1);
    const halves = run({ payMix: { full: 0, partial: 1 }, outcome: { completed: 1, noShow: 1 } }, busy).filter((p) => finished(p) && p.status === 'completed');
    expect(halves.filter((p) => paid(p) > 0 && paid(p) < p.totalAmount).length).toBeGreaterThanOrEqual(halves.length - 1);
  });

  it('advancePaidAt dates every deposit and prepayment, is asked for the 14:00, 15:00 and 16:00 cases, and never lets a payment be dated in the future', () => {
    const asked = [];
    const stamp = new Date('2026-12-10T03:00:00Z');
    const p = run({ advancePaidAt: (rng, info) => (asked.push(info), stamp) }, { ...busy, daysBack: 7, daysAhead: 5 });
    expect(new Set(asked.map((a) => a.hour))).toEqual(new Set([14, 15, 16]));
    expect(asked.every((a) => a.nowMs === NOW.getTime() && /^\d{4}-\d{2}-\d{2}$/.test(a.date))).toBe(true);
    const advance = p.filter((x) => x.payments.some((pay) => pay.paidAt.getTime() === stamp.getTime()));
    expect(advance.length).toBeGreaterThan(10);
    // a hook that returns the future is clamped to just before now
    const future = run({ advancePaidAt: () => new Date('2027-01-01T00:00:00Z') }, { ...busy, daysBack: 3, daysAhead: 5 });
    for (const x of future) for (const pay of x.payments) expect(pay.paidAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
    expect(future.some((x) => x.payments.some((pay) => pay.paidAt.getTime() === NOW.getTime() - 60_000))).toBe(true);
  });
});

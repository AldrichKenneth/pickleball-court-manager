// Builds a realistic week of bookings for trying the app out: past days (completed, no-shows, cancellations,
// partial and unpaid balances, a refund and a voided payment), today, and the next few days.
//
// planDemoWeek() needs no database and always gives the same answer for the same inputs, so it is unit tested.
// insertDemoWeek() writes the plan to MongoDB.
import { addDays, manilaNow } from '../lib/dates.js';
import { ratesForRange } from '../lib/pricing.js';
import { summarizeMoney } from '../lib/payments.js';

export const DEMO_CUSTOMERS = [
  { fullName: 'Maria Santos', contactNumber: '09171234567' },
  { fullName: 'Jun Reyes', contactNumber: '09181234567', notes: 'Regular, prefers Court 2' },
  { fullName: 'Ana Cruz', contactNumber: '09191234567' },
  { fullName: 'Paolo Dizon', contactNumber: '09201234567' },
  { fullName: 'Liza Ramos', contactNumber: '09211234567', notes: 'Plays with a group of 4 on weekends' },
  { fullName: 'Carlo Mendoza', contactNumber: '09221234567' },
  { fullName: 'Bea Villanueva', contactNumber: '09231234567' },
  { fullName: 'Noel Garcia', contactNumber: '09241234567' },
];

export const DEMO_ADDONS = [
  { name: 'Paddle rental', unitPrice: 100 },
  { name: 'Ball rental', unitPrice: 50 },
];

// Small deterministic random numbers (mulberry32), so the demo week is the same every time.
export function makeRng(seed = 20261216) {
  let a = seed >>> 0;
  const next = () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: (list) => list[Math.floor(next() * list.length)] };
}

// "2026-12-15" + hour -> the instant that hour starts in Manila (UTC+8, no daylight saving).
// An hour of 24 or more rolls over to the next day ("2026-12-15", 24, 5 is Dec 16, 00:05), because a venue that closes at
// midnight has endHour 24 and "T24:05:00" is not a valid time.
const atManila = (date, hour, minute = 0) => {
  const day = addDays(date, Math.floor(hour / 24));
  return new Date(`${day}T${String(hour % 24).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+08:00`);
};
const round50 = (n) => Math.max(50, Math.round(n / 50) * 50);

// courts: active courts (with rates). settings: openHour, closeHour, peak hours. addons: [{ _id, name, unitPrice }].
// perDay: how many bookings to TRY to place per court per day, [low, high] (clashes are dropped, so fewer land). The
// defaults make the quiet demo week; the load test passes bigger numbers. pickCustomer(rng) chooses who books; the
// default is anyone with equal chance.
// behaviour: how bookings behave, so the load test can imitate a real venue. Anything left out uses DEMO_BEHAVIOUR below,
// which draws the same random numbers as before, so the demo week is unchanged.
//   startHour(rng, settings, { weekend })  which hour an attempt starts at (default: mostly peak hours)
//   duration(rng)                          how many hours it lasts, 1 or more (default: usually 1, sometimes 2)
//   exists(rng, { offset, startHour, nowHour, weekend })  false = this booking is not there (skipped, its hours stay free);
//                                          offset is days from today (negative = past). It lets a quiet night have few bookings and
//                                          next week be mostly empty, because people have not booked it yet.
//   outcome { completed, noShow }          for games already played: the chance (0-1, cumulative) of completed, then no-show; the rest cancelled
//   futureCancel                           for games still to come: the chance of staying reserved; the rest are cancelled
//   payMix { full, partial }               for completed games: the chance (cumulative) of paid in full, then half paid; the rest never paid
//   advancePaidAt(rng, { date, hour, nowMs })  when a deposit or prepayment was made (default: the afternoon before the game)
// Returns [{ date, court, customer, startHour, endHour, status, slots, addOns, totalAmount, payments, notes, cancelReason }]
export const DEMO_PER_DAY = { weekday: [1, 3], weekend: [3, 5] };

export const DEMO_BEHAVIOUR = {
  // evenings are busier, so most bookings start in peak hours
  startHour: (rng, settings) => (rng.next() < 0.6 ? rng.int(settings.peakStartHour, settings.peakEndHour - 1) : rng.int(settings.openHour, settings.peakStartHour - 1)),
  duration: (rng) => (rng.next() < 0.45 ? 2 : 1),
  exists: () => true, // draws no random number
  outcome: { completed: 0.8, noShow: 0.9 },
  futureCancel: 0.9,
  payMix: { full: 0.7, partial: 0.85 },
  advancePaidAt: (rng, { date, hour }) => atManila(addDays(date, -1), hour),
};

export function planDemoWeek({
  now = new Date(),
  courts,
  customers,
  addons = [],
  settings,
  daysBack = 7,
  daysAhead = 3,
  seed,
  perDay = DEMO_PER_DAY,
  pickCustomer = (rng) => rng.pick(customers),
  behaviour = {},
}) {
  const rng = makeRng(seed);
  const { startHour: chooseStart, duration: chooseDuration, exists, futureCancel, advancePaidAt } = { ...DEMO_BEHAVIOUR, ...behaviour };
  const outcome = { ...DEMO_BEHAVIOUR.outcome, ...behaviour.outcome };
  const payMix = { ...DEMO_BEHAVIOUR.payMix, ...behaviour.payMix };
  const cur = manilaNow(now);
  const today = cur.date;
  const plan = [];
  const counters = new Map();
  const activeCourts = courts.filter((c) => c.status !== 'maintenance');

  for (let offset = -daysBack; offset <= daysAhead; offset += 1) {
    const date = addDays(today, offset);
    const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    for (const court of activeCourts) {
      const taken = new Set();
      const [low, high] = weekend ? perDay.weekend : perDay.weekday;
      const wanted = rng.int(low, high);
      for (let i = 0; i < wanted; i += 1) {
        const startHour = chooseStart(rng, settings, { weekend });
        const hours = chooseDuration(rng);
        const endHour = Math.min(startHour + hours, settings.closeHour);
        const range = Array.from({ length: endHour - startHour }, (_, k) => startHour + k);
        if (range.length === 0 || range.some((h) => taken.has(h))) continue;
        if (!exists(rng, { offset, startHour, nowHour: cur.hour, weekend })) continue;
        range.forEach((h) => taken.add(h));

        const customer = pickCustomer(rng);
        const slots = ratesForRange(court, settings, startHour, endHour);
        const addOns = [];
        if (addons.length > 0 && rng.next() < 0.3) {
          const item = rng.pick(addons);
          addOns.push({ item: item._id, name: item.name, qty: rng.int(1, 2), unitPrice: item.unitPrice });
        }
        const money = summarizeMoney({ slotTotal: slots.reduce((s, x) => s + x.rate, 0), addOns, payments: [] });
        const total = money.totalAmount;

        const started = offset < 0 || (offset === 0 && startHour <= cur.hour);
        const finished = offset < 0 || (offset === 0 && endHour <= cur.hour);
        const roll = rng.next();
        let status;
        if (finished) status = roll < outcome.completed ? 'completed' : roll < outcome.noShow ? 'no_show' : 'cancelled';
        else if (started) status = roll < 0.7 ? 'completed' : 'reserved'; // in progress
        else status = roll < futureCancel ? 'reserved' : 'cancelled';

        const payments = [];
        let cancelReason;
        const nowMs = now.getTime();
        const pay = (amount, method, paidAt, extra = {}) => {
          if (paidAt.getTime() > nowMs) paidAt = new Date(nowMs - 60_000);
          payments.push({ amount, method, referenceNo: method === 'gcash' ? `GC${rng.int(100000, 999999)}` : '', paidAt, ...extra });
        };
        const method = () => (rng.next() < 0.6 ? 'cash' : 'gcash');
        const when = rng.next();

        if (status === 'completed') {
          if (when < payMix.full) pay(total, method(), atManila(date, endHour, 5));
          else if (when < payMix.partial) pay(round50(total / 2), method(), atManila(date, startHour, 0)); // owes the rest
          // else: played and never paid (an overdue balance once the day has passed)
        } else if (status === 'no_show') {
          if (when < 0.5) pay(round50(total / 2), method(), advancePaidAt(rng, { date, hour: 15, nowMs })); // deposit kept
        } else if (status === 'cancelled') {
          cancelReason = rng.pick(['Customer cancelled', 'Rain', 'Double-checked schedule', 'Could not make it']);
          if (when < 0.5) {
            const deposit = round50(total / 2);
            if (when < 0.25) {
              // refunded: the payment was voided to take it out of revenue
              const paidAt = advancePaidAt(rng, { date, hour: 14, nowMs });
              pay(deposit, method(), paidAt, { voidedAt: new Date(Math.min(paidAt.getTime() + 3_600_000 * 20, nowMs - 30_000)), voidReason: 'Refunded to customer' });
            } else {
              pay(deposit, method(), advancePaidAt(rng, { date, hour: 14, nowMs })); // still shows as a refund due
            }
          }
        } else if (when < 0.4) {
          pay(round50(total / 2), method(), advancePaidAt(rng, { date, hour: 16, nowMs })); // deposit
        } else if (when < 0.5) {
          pay(total, method(), advancePaidAt(rng, { date, hour: 16, nowMs }));
        }

        const dayKey = date.replaceAll('-', '');
        const n = (counters.get(date) ?? 0) + 1;
        counters.set(date, n);
        plan.push({
          reservationCode: `PB-${dayKey}-${String(n).padStart(3, '0')}`,
          date,
          court,
          customer,
          startHour,
          endHour,
          hours: endHour - startHour,
          status,
          slots,
          addOns,
          totalAmount: total,
          payments,
          notes: rng.next() < 0.15 ? 'Bringing a group of 4' : '',
          cancelReason,
        });
      }
    }
  }
  ensureScenarios(plan, now, today);
  return plan;
}

// Random luck can miss a case, and the demo week exists to show every one of them. This makes sure the week has
// at least one refund still due, one refund already recorded (voided payment) and one overdue balance.
function ensureScenarios(plan, now, today) {
  const nowMs = now.getTime();
  const live = (p) => p.payments.filter((x) => !x.voidedAt);
  const deposit = (p, extra = {}) => {
    const amount = round50(p.totalAmount / 2);
    const paidAt = new Date(Math.min(atManila(addDays(p.date, -1), 14).getTime(), nowMs - 3_600_000));
    p.payments = [{ amount, method: 'cash', referenceNo: '', paidAt, ...extra }];
  };
  const cancel = (p) => {
    p.status = 'cancelled';
    p.cancelReason = 'Customer cancelled';
    p.payments = [];
  };
  const spare = (taken) => {
    const pool = plan.filter((p) => !taken.includes(p));
    return pool.find((p) => p.status === 'reserved' && p.date > today) ?? pool.find((p) => p.status === 'completed' && p.date < today);
  };

  const used = [];
  let refundDue = plan.find((p) => p.status === 'cancelled' && live(p).length > 0);
  if (!refundDue) {
    refundDue = plan.find((p) => p.status === 'cancelled' && p.payments.length === 0) ?? spare(used);
    if (refundDue) {
      cancel(refundDue);
      deposit(refundDue);
    }
  }
  if (refundDue) used.push(refundDue);

  let refunded = plan.find((p) => p.status === 'cancelled' && p.payments.some((x) => x.voidedAt));
  if (!refunded) {
    refunded = plan.find((p) => p.status === 'cancelled' && p.payments.length === 0 && !used.includes(p)) ?? spare(used);
    if (refunded) {
      cancel(refunded);
      deposit(refunded);
      const pay = refunded.payments[0];
      pay.voidedAt = new Date(Math.min(pay.paidAt.getTime() + 3_600_000 * 20, nowMs - 30_000));
      pay.voidReason = 'Refunded to customer';
    }
  }
  if (refunded) used.push(refunded);

  const overdue = plan.some((p) => p.status === 'completed' && p.date < today && live(p).reduce((s, x) => s + x.amount, 0) < p.totalAmount);
  if (!overdue) {
    const target = plan.find((p) => p.status === 'completed' && p.date < today && !used.includes(p));
    if (target) deposit(target); // played, only half paid
  }
}

// Writes a plan to MongoDB. `models` = { Reservation, Slot }. Every slot is inserted before its reservation, the way
// the booking service does, so the unique index guards the demo data too.
export async function insertDemoWeek({ plan, models: { Reservation, Slot }, createdBy }) {
  let reservations = 0;
  for (const p of plan) {
    const doc = new Reservation({
      reservationCode: p.reservationCode,
      customer: p.customer._id,
      court: p.court._id,
      date: p.date,
      startHour: p.startHour,
      endHour: p.endHour,
      hours: p.hours,
      status: p.status,
      payments: p.payments,
      addOns: p.addOns,
      notes: p.notes,
      createdBy,
      ...(p.status === 'cancelled' && { cancelledAt: new Date(), cancelReason: p.cancelReason }),
      ...summarizeMoney({ slotTotal: p.slots.reduce((s, x) => s + x.rate, 0), addOns: p.addOns, payments: p.payments }),
    });
    await Slot.insertMany(p.slots.map((s) => ({ reservation: doc._id, court: p.court._id, date: p.date, hour: s.hour, rate: s.rate, isActive: p.status !== 'cancelled' })));
    await doc.save();
    reservations += 1;
  }
  return reservations;
}

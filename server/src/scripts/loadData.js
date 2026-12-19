// Builds a believable data set for load testing: by default two weeks at a 4-court venue that is open all day (busy
// evenings, quiet nights, regulars, walk-ins, payments taken when people book or play, a few unpaid balances). For a
// stress test the same builder scales up: more courts, more customers, up to three years of history.
//
// makeLoadCustomers / makeLoadCourts / planLoad need no database and give the same answer for the same inputs,
// so they are unit tested. insertPlanInBatches writes a plan to MongoDB in big batches, so tens of thousands of
// bookings load in seconds. It reuses the demo-week planner, so the payment and status rules are the same ones.
import mongoose from 'mongoose';
import { addDays, manilaNow } from '../lib/dates.js';
import { summarizeMoney } from '../lib/payments.js';
import { DEMO_ADDONS, makeRng, planDemoWeek } from './demoData.js';

const FIRST_NAMES = [
  'Maria', 'Jun', 'Ana', 'Paolo', 'Liza', 'Carlo', 'Bea', 'Noel', 'Jose', 'Rica', 'Miguel', 'Katrina', 'Rafael', 'Janine', 'Mark',
  'Angela', 'Joshua', 'Camille', 'Patrick', 'Denise', 'Gabriel', 'Trisha', 'Francis', 'Hazel', 'Ramon', 'Cheska', 'Vincent', 'Mika',
  'Edgar', 'Lara', 'Dennis', 'Nina', 'Arvin', 'Joy', 'Kevin', 'Ellen', 'Ryan', 'Sarah', 'Jerome', 'Pia', 'Allan', 'Gina', 'Marco',
  'Tessa', 'Rolando', 'Iza', 'Benjie', 'Aileen', 'Chris', 'Mylene',
];
const LAST_NAMES = [
  'Santos', 'Reyes', 'Cruz', 'Dizon', 'Ramos', 'Mendoza', 'Villanueva', 'Garcia', 'Bautista', 'Aquino', 'Torres', 'Flores', 'Castillo',
  'Navarro', 'Domingo', 'Salazar', 'Pascual', 'Valdez', 'Soriano', 'Agustin', 'De Leon', 'Manalo', 'Lim', 'Tan', 'Yap', 'Go', 'Sy',
  'Chua', 'Ong', 'Uy', 'Cabrera', 'Ocampo', 'Lopez', 'Gonzales', 'Rivera', 'Del Rosario', 'Fernandez', 'Mercado', 'Tolentino', 'Magno',
  'Ignacio', 'Alvarez', 'Padilla', 'Hernandez', 'Marquez', 'Rosario', 'Estrada', 'Velasco', 'Macaraeg', 'Javier',
];

// n customers with real-looking names and 09XXXXXXXXX numbers. Names repeat now and then, like real life; the
// app does not require them to be unique.
export function makeLoadCustomers(n, seed = 20261220) {
  const rng = makeRng(seed);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const customer = {
      fullName: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
      contactNumber: `09${String(rng.int(0, 999999999)).padStart(9, '0')}`,
    };
    if (rng.next() < 0.03) customer.notes = 'Regular, prefers evening games';
    out.push(customer);
  }
  return out;
}

// Courts 1..n: two thirds outdoor (rounded up), the rest indoor (a little dearer), in the order they are listed in the app.
export function makeLoadCourts(n) {
  const outdoor = Math.ceil((n * 2) / 3);
  return Array.from({ length: n }, (_, i) => ({
    name: `Court ${i + 1}`,
    type: i < outdoor ? 'outdoor' : 'indoor',
    offPeakRate: i < outdoor ? 300 : 400,
    peakRate: i < outdoor ? 400 : 500,
    sortOrder: i,
  }));
}

// ---------- how a believable venue behaves ----------
// How many bookings to TRY to place per court per day. Some attempts clash with a booking already placed and are
// dropped, so fewer land. With the hour profile below, a 4-court venue ends up about a third full over the day:
// evenings nearly full, mornings and afternoons patchy, nights almost empty.
export const LOAD_PER_DAY = { weekday: [6, 10], weekend: [8, 12] };

// 3 days ahead is the range people really book in: tomorrow is fairly full, three days out is thin.
export const LOAD_DAYS_AHEAD = 3;
const AHEAD_FILL = { 1: 0.6, 2: 0.4, 3: 0.25 }; // how much of a normal day is already booked this far ahead
const TODAY_LATER_FILL = 0.9; // later today: most of it is booked, a few walk-ins are still to come

// Relative chance of a booking STARTING in each hour (0 = 12 AM). Early evening is the rush, nights are nearly empty;
// weekends shift towards the morning.
const START_WEIGHTS = {
  weekday: [2, 1, 0.5, 0.3, 0.5, 2, 6, 7, 6, 5, 4, 3, 3, 3, 3, 4, 7, 12, 16, 16, 14, 10, 6, 3],
  weekend: [3, 1.5, 0.5, 0.3, 0.5, 2, 5, 9, 11, 11, 9, 6, 4, 4, 5, 6, 8, 10, 12, 12, 10, 8, 5, 3],
};
const DURATION_WEIGHTS = [[1, 0.55], [2, 0.35], [3, 0.1]]; // [hours, chance]

const WALK_IN_SHARE = 0.1; // bookings made at the desk under "Walk-in guest"
const REGULAR_SHARE = 0.15; // the first 15% of customers are regulars...
const REGULAR_BOOKINGS = 0.4; // ...and make 4 in 10 of the named bookings

// One weighted draw from `weights` limited to hours lo..hi (a venue that is not open all day ignores the other hours).
export function pickWeightedHour(rng, weights, lo, hi) {
  let total = 0;
  for (let h = lo; h <= hi; h += 1) total += weights[h] ?? 0;
  let roll = rng.next() * total;
  for (let h = lo; h <= hi; h += 1) {
    roll -= weights[h] ?? 0;
    if (roll < 0) return h;
  }
  return hi;
}

// "2026-12-15" + hour + minute -> that instant in Manila.
const manilaTime = (date, hour, minute) => new Date(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+08:00`);

export const LOAD_BEHAVIOUR = {
  startHour: (rng, settings, { weekend }) => pickWeightedHour(rng, START_WEIGHTS[weekend ? 'weekend' : 'weekday'], settings.openHour, settings.closeHour - 1),
  duration: (rng) => {
    let roll = rng.next();
    for (const [hours, chance] of DURATION_WEIGHTS) {
      roll -= chance;
      if (roll < 0) return hours;
    }
    return 1;
  },
  // Days that have not happened yet only hold the bookings people have made SO FAR, so they are emptier the further ahead they are.
  exists: (rng, { offset, startHour, nowHour }) => {
    if (offset < 0) return true;
    if (offset === 0) return startHour <= nowHour || rng.next() < TODAY_LATER_FILL;
    return rng.next() < (AHEAD_FILL[offset] ?? 0.08);
  },
  outcome: { completed: 0.89, noShow: 0.93 }, // of played-out bookings: 89% played, 4% no-show, 7% cancelled
  futureCancel: 0.95, // 5% of upcoming bookings are already cancelled
  payMix: { full: 0.9, partial: 0.96 }, // of played bookings: 90% paid in full, 6% part-paid, 4% still owing
  // A deposit or prepayment is paid when the booking is made: one to six days before the game (mostly the day before),
  // never in the future. If that moment has not come yet (a game 3 days away that was booked yesterday), it was made recently.
  advancePaidAt: (rng, { date, nowMs }) => {
    const lead = 1 + Math.floor(rng.next() ** 2 * 6);
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - lead);
    const paidAt = manilaTime(day.toISOString().slice(0, 10), rng.int(9, 21), rng.int(0, 59));
    return paidAt.getTime() < nowMs - 60_000 ? paidAt : new Date(nowMs - rng.int(15, 60 * 48) * 60_000);
  },
};

// `courts` and `customers` are saved records (they have _id); `walkIn` is the saved "Walk-in guest" customer, if any.
// days = how many days of history before today. Returns the same plan shape as planDemoWeek.
export function planLoad({ now = new Date(), courts, customers, addons = [], settings, days = 10, walkIn = null, seed = 20261220 }) {
  const regulars = Math.max(1, Math.ceil(customers.length * REGULAR_SHARE));
  const pickCustomer = (rng) => {
    if (walkIn && rng.next() < WALK_IN_SHARE) return walkIn;
    return rng.next() < REGULAR_BOOKINGS ? customers[rng.int(0, regulars - 1)] : rng.pick(customers);
  };
  return planDemoWeek({
    now,
    courts,
    customers,
    addons,
    settings,
    daysBack: days,
    daysAhead: LOAD_DAYS_AHEAD,
    seed,
    perDay: LOAD_PER_DAY,
    pickCustomer,
    behaviour: LOAD_BEHAVIOUR,
  });
}

// What the Settings page would hold for the venue this test imitates: open 12 AM to 12 AM, peak 5 PM to 12 AM.
export const LOAD_SETTINGS = { openHour: 0, closeHour: 24, peakStartHour: 17, peakEndHour: 24 };
export { DEMO_ADDONS };

// Writes a plan in batches. Hours are inserted before the bookings that own them, the way the booking service does,
// so the unique "one booking per court per hour" index guards this data too (a clash would stop the load with an error).
// onProgress(done, total) is called after each batch.
export async function insertPlanInBatches({ plan, models: { Reservation, Slot }, createdBy, batchSize = 1000, onProgress = () => {} }) {
  const cancelledAt = new Date();
  let done = 0;
  for (let i = 0; i < plan.length; i += batchSize) {
    const slots = [];
    const reservations = [];
    for (const p of plan.slice(i, i + batchSize)) {
      const _id = new mongoose.Types.ObjectId();
      reservations.push({
        _id,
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
        ...(p.status === 'cancelled' && { cancelledAt, cancelReason: p.cancelReason }),
        ...summarizeMoney({ slotTotal: p.slots.reduce((s, x) => s + x.rate, 0), addOns: p.addOns, payments: p.payments }),
      });
      for (const s of p.slots) slots.push({ reservation: _id, court: p.court._id, date: p.date, hour: s.hour, rate: s.rate, isActive: p.status !== 'cancelled' });
    }
    await Slot.insertMany(slots);
    await Reservation.insertMany(reservations);
    done += reservations.length;
    onProgress(done, plan.length);
  }
  return done;
}

// Handy for the summary: today, the first day of the data and the last, in Manila.
export function loadSpan(now, days) {
  const today = manilaNow(now).date;
  return { today, first: addDays(today, -days), last: addDays(today, LOAD_DAYS_AHEAD) };
}

// Dashboard and report numbers.
//
// What the numbers mean (agreed with the owner):
//   Revenue      money actually collected: payments that are not voided, counted on the Manila day each
//                payment was received. Voiding a payment (for a mistake or a refund) removes it.
//   Utilization  booked hours / available hours. Booked = active slots (reserved, completed and no-show
//                bookings; cancelled ones released theirs). Available = open hours of ACTIVE courts only, so a
//                court in maintenance does not drag the percentage down.
//   Unpaid       bookings that are not cancelled and still owe money. Cancelled bookings with money still on
//                record are listed separately as "refunds due".
import Court, { courtOrder } from '../models/Court.js';
import Reservation from '../models/Reservation.js';
import Setting from '../models/Setting.js';
import Slot from '../models/Slot.js';
import { badRequest } from '../lib/errors.js';
import { VENUE_TZ, addDays, daysInclusive, eachDay, firstOfMonth, firstOfMonthsAgo, startOfDayManila } from '../lib/dates.js';
import { withDerived } from './reservationService.js';

export const MAX_DAYS = 366;
export const MAX_MONTHS = 60;

// ---------- pure helpers (unit tested without a database) ----------

// Checks a from/to range and the grouping; throws 400 with a plain message.
export function assertRange({ from, to, groupBy = 'day' }) {
  const days = daysInclusive(from, to);
  if (days < 1) throw badRequest('"From" must be on or before "To".');
  if (groupBy === 'day' && days > MAX_DAYS) throw badRequest(`Grouping by day is limited to ${MAX_DAYS} days. Choose a shorter range or group by month.`);
  if (groupBy === 'month' && days > MAX_MONTHS * 31) throw badRequest(`Grouping by month is limited to ${MAX_MONTHS} months.`);
  if (groupBy === 'utilization' && days > MAX_DAYS) throw badRequest(`Utilization is limited to ${MAX_DAYS} days.`);
  return days;
}

export const bucketOf = (date, groupBy) => (groupBy === 'month' ? date.slice(0, 7) : date);

// Every bucket between from and to, in order, with zeros where nothing was collected.
export function fillSeries({ from, to, groupBy, totals }) {
  const keys = [...new Set(eachDay(from, to).map((d) => bucketOf(d, groupBy)))];
  return keys.map((key) => ({ key, total: totals.get(key)?.total ?? 0, count: totals.get(key)?.count ?? 0 }));
}

// Per-court utilization. `bookedByCourt` is a Map of courtId -> booked hours.
export function utilizationRows({ courts, bookedByCourt, days, settings }) {
  const openHoursPerDay = settings.closeHour - settings.openHour;
  const rows = courts.map((c) => {
    const active = c.status === 'active';
    const bookedHours = bookedByCourt.get(String(c._id)) ?? 0;
    const availableHours = active ? openHoursPerDay * days : 0;
    return {
      _id: c._id,
      name: c.name,
      type: c.type,
      status: c.status,
      bookedHours,
      availableHours,
      utilization: availableHours > 0 ? Math.round((bookedHours / availableHours) * 100) : null,
    };
  });
  const active = rows.filter((r) => r.status === 'active');
  const booked = active.reduce((s, r) => s + r.bookedHours, 0);
  const available = active.reduce((s, r) => s + r.availableHours, 0);
  return {
    courts: rows,
    overall: { bookedHours: booked, availableHours: available, utilization: available > 0 ? Math.round((booked / available) * 100) : null },
  };
}

// Totals for an unpaid list. `today` decides what is overdue: a booking whose play date has passed.
export function unpaidTotals(items, today) {
  const overdue = items.filter((r) => r.date < today);
  return {
    count: items.length,
    balance: items.reduce((s, r) => s + r.balance, 0),
    overdueCount: overdue.length,
    overdueBalance: overdue.reduce((s, r) => s + r.balance, 0),
  };
}

// ---------- database steps ----------

const dayExpr = { $dateToString: { format: '%Y-%m-%d', date: '$payments.paidAt', timezone: VENUE_TZ } };

// Collected money per bucket, plus totals by payment method.
export async function revenueReport({ from, to, groupBy = 'day' }) {
  assertRange({ from, to, groupBy });
  const paidInRange = { $gte: startOfDayManila(from), $lt: startOfDayManila(addDays(to, 1)) };
  const match = {
    'payments.voidedAt': { $exists: false },
    'payments.paidAt': paidInRange,
  };
  const rows = await Reservation.aggregate([
    // First narrow to reservations that have at least one payment in the range (uses the payments.paidAt index), so
    // only those get unwound. The second $match is still needed: it drops the out-of-range and voided payments
    // of the reservations that did match. The numbers are the same as unwinding everything first, just much less work.
    { $match: { 'payments.paidAt': paidInRange } },
    { $unwind: '$payments' },
    { $match: match },
    { $group: { _id: { day: dayExpr, method: '$payments.method' }, total: { $sum: '$payments.amount' }, count: { $sum: 1 } } },
  ]);

  const totals = new Map();
  const byMethod = { cash: 0, gcash: 0, other: 0 };
  for (const r of rows) {
    const key = bucketOf(r._id.day, groupBy);
    const cur = totals.get(key) ?? { total: 0, count: 0 };
    totals.set(key, { total: cur.total + r.total, count: cur.count + r.count });
    byMethod[r._id.method] = (byMethod[r._id.method] ?? 0) + r.total;
  }
  const series = fillSeries({ from, to, groupBy, totals });
  return { from, to, groupBy, series, total: series.reduce((s, b) => s + b.total, 0), paymentCount: series.reduce((s, b) => s + b.count, 0), byMethod };
}

export async function utilizationReport({ from, to }) {
  const days = assertRange({ from, to, groupBy: 'utilization' });
  const [settings, courts, booked] = await Promise.all([
    Setting.getMain(),
    Court.find().sort(courtOrder).lean(),
    Slot.aggregate([{ $match: { date: { $gte: from, $lte: to }, isActive: true } }, { $group: { _id: '$court', hours: { $sum: 1 } } }]),
  ]);
  const bookedByCourt = new Map(booked.map((b) => [String(b._id), b.hours]));
  return { from, to, days, openHour: settings.openHour, closeHour: settings.closeHour, ...utilizationRows({ courts, bookedByCourt, days, settings }) };
}

// Unpaid and partial bookings (oldest first) with totals over ALL of them, plus refunds due on cancelled ones.
export async function unpaidReport({ today, limit = 100 }) {
  const unpaidFilter = { status: { $ne: 'cancelled' }, paymentStatus: { $in: ['unpaid', 'partial'] } };
  const refundFilter = { status: 'cancelled', amountPaid: { $gt: 0 } };
  const populate = (q) => q.populate('customer', 'fullName contactNumber').populate('court', 'name').lean();

  const [allUnpaid, allRefunds, unpaidRows, refundRows] = await Promise.all([
    Reservation.find(unpaidFilter).select('date totalAmount amountPaid status').lean(),
    Reservation.find(refundFilter).select('amountPaid status').lean(),
    populate(Reservation.find(unpaidFilter).sort({ date: 1, startHour: 1 }).limit(limit)),
    populate(Reservation.find(refundFilter).sort({ date: -1, startHour: -1 }).limit(limit)),
  ]);

  const totals = unpaidTotals(allUnpaid.map((r) => withDerived(r)), today);
  const items = unpaidRows.map((r) => ({ ...withDerived(r), overdue: r.date < today }));
  const refunds = refundRows.map((r) => withDerived(r));
  return {
    today,
    ...totals,
    truncated: totals.count > items.length,
    items,
    refundsDue: { count: allRefunds.length, amount: allRefunds.reduce((s, r) => s + r.amountPaid, 0), items: refunds },
  };
}

// Everything the stat cards and tables on the dashboard need for one day.
export async function dashboardSummary({ date }) {
  const monthFrom = firstOfMonth(date);
  const [today, month, unpaid, reservations] = await Promise.all([
    revenueReport({ from: date, to: date }),
    revenueReport({ from: monthFrom, to: date }),
    unpaidReport({ today: date, limit: 5 }),
    Reservation.find({ date, status: { $ne: 'cancelled' } })
      .sort({ startHour: 1 })
      .populate('customer', 'fullName')
      .populate('court', 'name')
      .lean(),
  ]);
  return {
    date,
    monthFrom,
    reservationsToday: {
      count: reservations.length,
      hours: reservations.reduce((s, r) => s + r.hours, 0),
      bookedAmount: reservations.reduce((s, r) => s + r.totalAmount, 0),
    },
    // Money RECEIVED on this day (payments dated this Manila day, voided ones left out), whichever day the booking is for:
    // a deposit for next week or the balance of last week counts too. So it is not comparable to
    // reservationsToday.bookedAmount, which is the price of the games played today.
    collectedToday: today.total,
    paymentsToday: today.paymentCount,
    collectedTodayByMethod: Object.fromEntries(Object.entries(today.byMethod).filter(([, amount]) => amount > 0)), // only methods used
    collectedMonth: month.total,
    unpaid: { count: unpaid.count, balance: unpaid.balance, overdueCount: unpaid.overdueCount, overdueBalance: unpaid.overdueBalance },
    reservations: reservations.map((r) => withDerived(r)),
    needsPayment: unpaid.items,
  };
}

// Range to use when the caller sends none (or only "to"): 30 days, or 12 months, ending on `to`.
export function defaultRange({ groupBy = 'day', to }) {
  return { from: groupBy === 'month' ? firstOfMonthsAgo(to, 11) : addDays(to, -29), to };
}

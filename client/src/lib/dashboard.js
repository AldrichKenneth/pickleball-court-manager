// Pure helpers for the dashboard (no React), so the rules are easy to read and check.
import { addDays } from '@/lib/dates';

export const greeting = (hour) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
export const firstName = (name = '') => name.trim().split(/\s+/)[0] || '';
export const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// Whole-number percent change, or null when there is nothing earlier to compare with.
export const pctChange = (current, previous) => (previous > 0 ? Math.round(((current - previous) / previous) * 100) : null);

const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-12

// The same days of the month before: for Dec 18 it is Nov 1 to Nov 18 (clamped when last month was shorter).
export function previousMonthRange(date) {
  const [y, m, d] = date.split('-').map(Number);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const pd = String(Math.min(d, daysInMonth(py, pm))).padStart(2, '0');
  const mm = String(pm).padStart(2, '0');
  return { from: `${py}-${mm}-01`, to: `${py}-${mm}-${pd}` };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (date) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}`;
// "Nov 1–18" within one month, "Nov 28 – Dec 4" across two.
export function rangeLabel(from, to) {
  if (from === to) return short(from);
  return from.slice(0, 7) === to.slice(0, 7) ? `${short(from)}–${Number(to.slice(8, 10))}` : `${short(from)} – ${short(to)}`;
}

// Revenue periods. `series` holds the previous period first and the current one last (2n days), so one request
// gives both. `days` of 90 are shown as weekly bars (90 daily bars cannot be read on a phone).
export const PERIODS = { '7D': 7, '30D': 30, '90D': 90 };

export function splitPeriods(series, days) {
  return { previous: series.slice(0, Math.max(series.length - days, 0)), current: series.slice(-days) };
}

// Chunks of 7 days counted back from the last day, so the last bar always ends today. The oldest bar may be shorter.
export function weeklyBuckets(series) {
  const out = [];
  for (let end = series.length; end > 0; end -= 7) {
    const chunk = series.slice(Math.max(end - 7, 0), end);
    out.unshift({
      key: chunk[0].key,
      to: chunk[chunk.length - 1].key,
      total: chunk.reduce((s, b) => s + b.total, 0),
      count: chunk.reduce((s, b) => s + b.count, 0),
    });
  }
  return out;
}

export const sum = (rows) => rows.reduce((s, r) => s + r.total, 0);

// ---------- courts today ----------

// One court's day as a list of booking blocks (consecutive hours of the same reservation merged).
// kind: inplay | done | noshow | paid | partial | unpaid | booked
export function courtBlocks(court, nowHour) {
  const blocks = [];
  for (const cell of court.hours) {
    const r = cell.reservation;
    if (cell.state !== 'booked') continue;
    const last = blocks[blocks.length - 1];
    if (r && last && last.id === r._id) {
      last.endHour = cell.hour + 1;
      continue;
    }
    blocks.push({
      id: r?._id ?? `${court._id}-${cell.hour}`,
      reservationId: r?._id ?? null,
      customerName: r?.customerName ?? 'Booked',
      code: r?.reservationCode,
      startHour: cell.hour,
      endHour: cell.hour + 1,
      totalAmount: r?.totalAmount ?? 0,
      amountPaid: r?.amountPaid ?? 0,
      status: r?.status ?? 'reserved',
      paymentStatus: r?.paymentStatus ?? 'unpaid',
    });
  }
  for (const b of blocks) {
    b.hours = b.endHour - b.startHour;
    b.balance = Math.max(b.totalAmount - b.amountPaid, 0);
    b.kind =
      b.status === 'completed' ? 'done'
      : b.status === 'no_show' ? 'noshow'
      : b.startHour <= nowHour && nowHour < b.endHour ? 'inplay'
      : b.paymentStatus === 'paid' ? 'paid'
      : b.paymentStatus === 'partial' ? 'partial'
      : 'unpaid';
  }
  return blocks;
}

// Everything the "Today on court" rows need to say about one court.
export function courtSummary(court, day) {
  const { hour: nowHour } = day.now;
  const { openHour, closeHour } = day.settings;
  const open = nowHour >= openHour && nowHour < closeHour;
  const blocks = courtBlocks(court, nowHour);
  const bookedHours = blocks.reduce((s, b) => s + b.hours, 0);
  const span = closeHour - openHour;
  const current = open ? blocks.find((b) => b.startHour <= nowHour && nowHour < b.endHour) : undefined;
  const upcoming = blocks.filter((b) => b.startHour > nowHour);
  let state = 'free';
  if (court.status !== 'active') state = 'maintenance';
  else if (!open) state = 'closed';
  else if (current && current.kind === 'inplay') state = 'inplay';
  else if (current) state = 'done'; // an hour that is booked but already marked completed or no-show
  const freeUntil = upcoming[0]?.startHour ?? closeHour;
  return {
    court,
    blocks,
    state,
    current,
    next: state === 'inplay' || state === 'done' ? upcoming.find((b) => b.startHour >= current.endHour) : upcoming[0],
    bookedHours,
    utilization: court.status === 'active' ? pct(bookedHours, span) : null,
    freeUntil,
  };
}

// Bookings still to come today (not completed or no-show), soonest first, for "Up next".
export function upcomingBookings(reservations, nowHour) {
  return reservations
    .filter((r) => r.status === 'reserved' && r.startHour > nowHour)
    .sort((a, b) => a.startHour - b.startHour || (a.court?.name ?? '').localeCompare(b.court?.name ?? ''));
}

export const inPlayBookings = (reservations, nowHour) => reservations.filter((r) => r.status === 'reserved' && r.startHour <= nowHour && nowHour < r.endHour);

// "Court 3" -> "C3"; any other name -> its first two letters.
export const shortCourt = (name = '') => {
  const m = /^court\s*(\d+)$/i.exec(name.trim());
  return m ? `C${m[1]}` : name.trim().slice(0, 2).toUpperCase() || '?';
};

// Dates are stored as "YYYY-MM-DD" text and hours as integers (0-23), so no time zone
// conversion ever touches stored data. Only "what time is it now?" needs a time zone,
// and Manila is UTC+8 with no daylight saving.
export const VENUE_TZ = 'Asia/Manila';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// Current date and hour in Manila. `now` can be passed in for tests.
export function manilaNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VENUE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

// True when the one-hour slot starting at `hour` on `date` has already begun.
export function isSlotInPast(date, hour, now = new Date()) {
  const cur = manilaNow(now);
  if (date < cur.date) return true; // "YYYY-MM-DD" strings sort correctly
  if (date > cur.date) return false;
  return hour < cur.hour;
}

// True once the first hour of a reservation has begun (used to allow completed / no-show).
export function hasStarted(date, startHour, now = new Date()) {
  const cur = manilaNow(now);
  if (date < cur.date) return true;
  if (date > cur.date) return false;
  return startHour <= cur.hour;
}

// 0..24 -> "12 AM", "6 AM", "12 PM", "10 PM" (24 = midnight at the end of the day)
export const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? 'AM' : 'PM'}`;

export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

const utcMs = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

// Number of days from `from` to `to`, both included. Zero or negative when `to` is before `from`.
export const daysInclusive = (from, to) => Math.round((utcMs(to) - utcMs(from)) / 86_400_000) + 1;

// Every date from `from` to `to`, inclusive, as "YYYY-MM-DD".
export function eachDay(from, to) {
  return Array.from({ length: Math.max(daysInclusive(from, to), 0) }, (_, i) => addDays(from, i));
}

// The instant a Manila calendar day begins. Manila is UTC+8 all year.
export const startOfDayManila = (date) => new Date(`${date}T00:00:00+08:00`);

export const firstOfMonth = (date) => `${date.slice(0, 7)}-01`;

// Moves a date back by whole months and lands on the 1st: ("2026-12-16", 11) -> "2026-01-01".
export function firstOfMonthsAgo(date, months) {
  const [y, m] = date.split('-').map(Number);
  const idx = y * 12 + (m - 1) - months;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}-01`;
}

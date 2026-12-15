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

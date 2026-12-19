// Rules for changing the venue's opening hours. Shortening the day would hide any booking outside the new hours from
// the Schedule, Dashboard and the availability image while its money still counts, so the change is refused until
// those bookings are moved or cancelled.
import Reservation from '../models/Reservation.js';
import Setting from '../models/Setting.js';
import Slot from '../models/Slot.js';
import { conflict } from '../lib/errors.js';
import { hourLabel, manilaNow } from '../lib/dates.js';

const SHOWN = 5; // bookings named in the message; the rest are counted

// ---------- pure rules (unit tested without a database) ----------

// Bookings that are still to come, still reserved, and have at least one hour outside openHour..closeHour.
//   slots         [{ reservation, date, hour, isActive }]
//   reservations  [{ _id, reservationCode, date, startHour, endHour, status, customer: { fullName } }]
// "Still to come" = a later day, or today at this hour or later. Completed, no-show and cancelled bookings never block.
export function findOutsideHours({ slots, reservations, openHour, closeHour, today, nowHour }) {
  const byId = new Map(reservations.map((r) => [String(r._id), r]));
  const seen = new Set();
  const found = [];
  for (const s of slots) {
    if (s.isActive === false) continue;
    if (s.hour >= openHour && s.hour < closeHour) continue;
    if (s.date < today || (s.date === today && s.hour < nowHour)) continue;
    const r = byId.get(String(s.reservation));
    if (!r || r.status !== 'reserved' || seen.has(String(r._id))) continue;
    seen.add(String(r._id));
    found.push({
      code: r.reservationCode,
      date: r.date,
      startHour: r.startHour,
      endHour: r.endHour,
      customerName: r.customer?.fullName ?? 'Unknown customer',
    });
  }
  return found.sort((a, b) => a.date.localeCompare(b.date) || a.startHour - b.startHour || a.code.localeCompare(b.code));
}

// "2026-12-20" -> "Sat 20 Dec"
export function shortDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).formatToParts(new Date(Date.UTC(y, m - 1, d)));
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('weekday')} ${get('day')} ${get('month')}`;
}

// The sentence shown in Settings. One booking per line.
export function outsideHoursMessage({ bookings, openHour, closeHour }) {
  const n = bookings.length;
  const lines = bookings
    .slice(0, SHOWN)
    .map((b) => `• ${b.code}: ${shortDate(b.date)}, ${hourLabel(b.startHour)} to ${hourLabel(b.endHour)}, ${b.customerName}`);
  if (n > SHOWN) lines.push(`…and ${n - SHOWN} more.`);
  return [
    `These hours cannot be saved yet. ${n === 1 ? '1 upcoming booking falls' : `${n} upcoming bookings fall`} outside ${hourLabel(openHour)} to ${hourLabel(closeHour)}:`,
    ...lines,
    'Move or cancel them first, or choose wider hours.',
  ].join('\n');
}

// ---------- database step ----------

// Throws a 409 naming the bookings that would be left outside the new hours. Does nothing when the open and close
// hours are not changing (peak-hour edits always go through).
export async function assertHoursChangeAllowed({ openHour, closeHour, nowDate = new Date() }) {
  const current = await Setting.getMain();
  if (current.openHour === openHour && current.closeHour === closeHour) return;

  const { date: today, hour: nowHour } = manilaNow(nowDate);
  const slots = await Slot.find({
    isActive: true,
    date: { $gte: today },
    $or: [{ hour: { $lt: openHour } }, { hour: { $gte: closeHour } }],
  })
    .select('reservation date hour isActive')
    .lean();
  if (slots.length === 0) return;

  const ids = [...new Set(slots.map((s) => String(s.reservation)))];
  const reservations = await Reservation.find({ _id: { $in: ids }, status: 'reserved' }).populate('customer', 'fullName').lean();
  const bookings = findOutsideHours({ slots, reservations, openHour, closeHour, today, nowHour });
  if (bookings.length > 0) throw conflict(outsideHoursMessage({ bookings, openHour, closeHour }));
}

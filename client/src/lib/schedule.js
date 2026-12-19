// Pure helpers for the schedule page (no React), so the rules are easy to read and check.
import { addDays } from '@/lib/dates';

export const ROW = 60; // px per hour in the grid
export const HEAD = 52; // px of the court-name header

// One court's day as a list of items that together cover every hour exactly once:
//   block  - a reservation (consecutive hours of the same reservation are merged)
//   maint  - maintenance (consecutive hours merged)
//   past   - a free hour that has already gone by
//   free   - a free hour that can be booked
export function courtItems(court, nowHour, isToday) {
  const items = [];
  for (const cell of court.hours) {
    const h = cell.hour;
    const last = items[items.length - 1];
    if (cell.state === 'booked') {
      const r = cell.reservation;
      if (r && last?.type === 'block' && last.id === r._id) {
        last.end = h + 1;
        continue;
      }
      items.push({ type: 'block', id: r?._id ?? `${court._id}-${h}`, reservation: r ?? null, start: h, end: h + 1 });
    } else if (cell.state === 'maintenance') {
      if (last?.type === 'maint') {
        last.end = h + 1;
        continue;
      }
      items.push({ type: 'maint', id: `${court._id}-m${h}`, start: h, end: h + 1 });
    } else if (cell.state === 'past') {
      items.push({ type: 'past', id: `${court._id}-p${h}`, start: h, end: h + 1 });
    } else {
      items.push({ type: 'free', id: `${court._id}-f${h}`, start: h, end: h + 1, rate: cell.rate });
    }
  }
  for (const it of items) {
    if (it.type !== 'block') continue;
    const r = it.reservation;
    it.hours = it.end - it.start;
    it.customerName = r?.customerName ?? 'Booked';
    it.status = r?.status ?? 'reserved';
    it.paymentStatus = r?.paymentStatus ?? 'unpaid';
    it.balance = Math.max((r?.totalAmount ?? 0) - (r?.amountPaid ?? 0), 0);
    it.paid = r?.amountPaid ?? 0;
    it.kind =
      it.status === 'completed' ? 'done'
      : it.status === 'no_show' ? 'noshow'
      : isToday && it.start <= nowHour && nowHour < it.end ? 'inplay'
      : it.paymentStatus === 'paid' ? 'paid'
      : it.paymentStatus === 'partial' ? 'partial'
      : 'unpaid';
  }
  return items;
}

export const isInteractive = (it) => it.type === 'free' || (it.type === 'block' && it.reservation);

const PAY_WORD = { paid: 'Paid', partial: 'Partial', unpaid: 'Unpaid' };
export const payWord = (b) => PAY_WORD[b.paymentStatus] ?? 'Unpaid';

// The words under a booking's name, and what is still owed (shown after them when there is room).
export function blockLine(b, peso) {
  if (b.kind === 'done') return { words: 'Completed', money: '' };
  if (b.kind === 'noshow') return { words: 'No-show', money: '' };
  if (b.kind === 'inplay') return { words: `Playing · ${payWord(b)}`, money: '' };
  return { words: payWord(b), money: b.paymentStatus === 'paid' ? '' : peso(b.balance) };
}

// Monday to Sunday of the week that holds `date`.
export function weekOf(date) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const monday = addDays(date, -((dow + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

// Courts that are free this very hour, for today only. null when there is no such hour (closed) or it is not today.
export function freeNow(day) {
  if (!day || day.date !== day.now.date) return null;
  const active = day.courts.filter((c) => c.status === 'active');
  if (active.length === 0) return null;
  let seen = false;
  let free = 0;
  for (const c of active) {
    const cell = c.hours.find((x) => x.hour === day.now.hour);
    if (!cell) continue;
    seen = true;
    if (cell.state === 'available') free += 1;
  }
  return seen ? { free, total: active.length } : null;
}

// How many different reservations the day holds.
export function bookingCount(day) {
  const ids = new Set();
  for (const c of day?.courts ?? []) for (const h of c.hours) if (h.reservation) ids.add(h.reservation._id);
  return ids.size;
}

// Finds where an arrow key should go. `cols` is [{ items }] and `from` is the item the focus is on.
// Up and down stay in the court; left and right keep the hour. Items that cannot be clicked are skipped.
export function arrowTarget(cols, ci, from, key) {
  const live = (c) => cols[c].items.filter(isInteractive);
  if (key === 'ArrowDown') {
    const next = live(ci).find((it) => it.start >= from.end);
    return next && { ci, item: next };
  }
  if (key === 'ArrowUp') {
    const prev = live(ci).filter((it) => it.end <= from.start).pop();
    return prev && { ci, item: prev };
  }
  const step = key === 'ArrowRight' ? 1 : -1;
  for (let c = ci + step; c >= 0 && c < cols.length; c += step) {
    const items = live(c);
    if (items.length === 0) continue;
    const same = items.find((it) => it.start <= from.start && from.start < it.end);
    if (same) return { ci: c, item: same };
    const near = [...items].sort((a, b) => Math.abs(a.start - from.start) - Math.abs(b.start - from.start))[0];
    return { ci: c, item: near };
  }
  return undefined;
}

import Court, { courtOrder } from '../models/Court.js';
import Reservation from '../models/Reservation.js';
import Setting from '../models/Setting.js';
import Slot from '../models/Slot.js';
import { isSlotInPast, manilaNow } from '../lib/dates.js';
import { rateForHour } from '../lib/pricing.js';

// ---------- pure helpers (unit tested without a database) ----------

const summarize = (r) =>
  r && {
    _id: r._id,
    reservationCode: r.reservationCode,
    customerName: r.customer?.fullName ?? 'Unknown customer',
    startHour: r.startHour,
    endHour: r.endHour,
    hours: r.hours,
    totalAmount: r.totalAmount,
    amountPaid: r.amountPaid,
    paymentStatus: r.paymentStatus,
    status: r.status,
  };

// Builds the grid for one date. Cell states, in priority order:
//   booked       an active slot exists (shown even if the hour has passed, or the court is now in maintenance)
//   maintenance  the court is not active
//   past         the hour has already started
//   available    free to book
export function buildDay({ date, settings, courts, slots, reservations, nowDate = new Date() }) {
  const reservationById = new Map(reservations.map((r) => [String(r._id), r]));
  const slotByCell = new Map(slots.map((s) => [`${s.court}:${s.hour}`, s]));
  const hours = [];
  for (let h = settings.openHour; h < settings.closeHour; h += 1) hours.push(h);

  return {
    date,
    now: manilaNow(nowDate),
    settings: {
      venueName: settings.venueName,
      openHour: settings.openHour,
      closeHour: settings.closeHour,
      peakStartHour: settings.peakStartHour,
      peakEndHour: settings.peakEndHour,
    },
    courts: courts.map((court) => ({
      _id: court._id,
      name: court.name,
      type: court.type,
      status: court.status,
      offPeakRate: court.offPeakRate,
      peakRate: court.peakRate,
      hours: hours.map((hour) => {
        const rate = rateForHour(court, settings, hour);
        const slot = slotByCell.get(`${court._id}:${hour}`);
        if (slot) return { hour, rate, state: 'booked', reservation: summarize(reservationById.get(String(slot.reservation))) ?? null };
        if (court.status !== 'active') return { hour, rate, state: 'maintenance' };
        if (isSlotInPast(date, hour, nowDate)) return { hour, rate, state: 'past' };
        return { hour, rate, state: 'available' };
      }),
    })),
  };
}

// Free hours of one court, plus the unbroken runs of free hours (what the booking drawer offers).
export function availabilityForCourt(court) {
  const freeHours = court.hours.filter((c) => c.state === 'available').map(({ hour, rate }) => ({ hour, rate }));
  const ranges = [];
  for (const { hour } of freeHours) {
    const last = ranges[ranges.length - 1];
    if (last && last.endHour === hour) last.endHour = hour + 1;
    else ranges.push({ startHour: hour, endHour: hour + 1 });
  }
  return { freeHours, ranges };
}

// Walk-in: the first active court (by name) that is free for the current hour, or a reason why not.
export function pickWalkInCourt(day) {
  const { hour } = day.now;
  const { openHour, closeHour } = day.settings;
  if (hour < openHour || hour >= closeHour) return { reason: 'closed', hour };
  for (const court of day.courts) {
    const cell = court.hours.find((c) => c.hour === hour);
    if (cell?.state === 'available') return { court, hour };
  }
  return { reason: 'full', hour };
}

// ---------- database step ----------

export async function loadDay(date, nowDate = new Date()) {
  const [settings, courts, slots] = await Promise.all([
    Setting.getMain(),
    Court.find().sort(courtOrder).lean(),
    Slot.find({ date, isActive: true }).lean(),
  ]);
  const reservationIds = [...new Set(slots.map((s) => String(s.reservation)))];
  const reservations = reservationIds.length
    ? await Reservation.find({ _id: { $in: reservationIds } }).populate('customer', 'fullName').lean()
    : [];
  return buildDay({ date, settings, courts, slots, reservations, nowDate });
}

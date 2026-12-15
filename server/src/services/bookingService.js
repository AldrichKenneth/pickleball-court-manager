import Court from '../models/Court.js';
import Customer from '../models/Customer.js';
import Reservation from '../models/Reservation.js';
import Setting from '../models/Setting.js';
import Slot from '../models/Slot.js';
import { badRequest, notFound } from '../lib/errors.js';
import { hourLabel, isSlotInPast } from '../lib/dates.js';
import { ratesForRange } from '../lib/pricing.js';
import { paymentStatusFor } from '../lib/payments.js';
import { discardSlots, newId, reserveSlots } from './slotService.js';

// ---------- pure helpers (unit tested without a database) ----------

// Rules that depend only on the court, the settings and the clock.
export function validateBookingWindow({ court, settings, date, startHour, endHour, nowDate = new Date() }) {
  if (court.status !== 'active') {
    throw badRequest(`${court.name} is under maintenance and cannot be booked.`);
  }
  if (startHour < settings.openHour || endHour > settings.closeHour) {
    throw badRequest(
      `Bookings are only possible between ${hourLabel(settings.openHour)} and ${hourLabel(settings.closeHour)}.`,
    );
  }
  if (isSlotInPast(date, startHour, nowDate)) {
    throw badRequest('That hour has already started. Choose a later hour or date.');
  }
}

// PB-YYYYMMDD-NNN, where YYYYMMDD is the play date and NNN counts up within that date.
export function formatCode(date, n) {
  return `PB-${date.replaceAll('-', '')}-${String(n).padStart(3, '0')}`;
}
export function nextNumber(lastCode) {
  if (!lastCode) return 1;
  return Number.parseInt(lastCode.split('-')[2], 10) + 1;
}

// ---------- database steps ----------

async function nextReservationCode(date) {
  const prefix = `PB-${date.replaceAll('-', '')}-`;
  const last = await Reservation.findOne({ reservationCode: { $regex: `^${prefix}` } })
    .sort({ reservationCode: -1 })
    .select('reservationCode')
    .lean();
  return formatCode(date, nextNumber(last?.reservationCode));
}

// Creates a reservation. `input` has already been checked by Zod (see routes/reservations.js).
//
// Order matters:
//   1. check everything that can be checked without touching slots
//   2. reserveSlots(): the unique index decides who wins a race; it rolls itself back on conflict
//   3. create the reservation with the same pre-generated _id; if that fails, discard the slots
export async function createReservation({ input, user, nowDate = new Date() }) {
  const { date, startHour, endHour, payment, notes } = input;

  const [settings, court, customer] = await Promise.all([
    Setting.getMain(),
    Court.findById(input.court),
    Customer.findOne({ _id: input.customer, isActive: true }),
  ]);
  if (!court) throw notFound('Court not found.');
  if (!customer) throw notFound('Customer not found.');

  validateBookingWindow({ court, settings, date, startHour, endHour, nowDate });

  const rates = ratesForRange(court, settings, startHour, endHour);
  const totalAmount = rates.reduce((sum, r) => sum + r.rate, 0);

  if (payment && payment.amount > totalAmount) {
    throw badRequest(`The deposit (₱${payment.amount}) is more than the total (₱${totalAmount}).`);
  }
  const amountPaid = payment?.amount ?? 0;

  const reservationId = newId();
  await reserveSlots({ reservationId, courtId: court._id, courtName: court.name, date, rates });

  try {
    // The code is read then used, so two bookings on the same date at the same instant could pick the same
    // number. The unique index on reservationCode rejects the loser, which simply tries the next number.
    for (let attempt = 1; ; attempt += 1) {
      try {
        const created = await Reservation.create({
          _id: reservationId,
          reservationCode: await nextReservationCode(date),
          customer: customer._id,
          court: court._id,
          date,
          startHour,
          endHour,
          hours: endHour - startHour,
          totalAmount,
          amountPaid,
          paymentStatus: paymentStatusFor(totalAmount, amountPaid),
          status: 'reserved',
          payments: payment
            ? [{ amount: payment.amount, method: payment.method, referenceNo: payment.referenceNo, paidAt: nowDate, receivedBy: user._id }]
            : [],
          addOns: [], // add-ons arrive on Day 3
          notes,
          createdBy: user._id,
        });
        return created;
      } catch (err) {
        const codeClash = err?.code === 11000 && err?.keyPattern?.reservationCode;
        if (!codeClash || attempt >= 5) throw err;
      }
    }
  } catch (err) {
    await discardSlots(reservationId);
    throw err;
  }
}

// Reservation with customer, court and its slots, for the details panel.
export async function getReservationDetails(id) {
  const reservation = await Reservation.findById(id)
    .populate('customer', 'fullName contactNumber email')
    .populate('court', 'name type')
    .populate('createdBy', 'name')
    .lean();
  if (!reservation) throw notFound('Reservation not found.');
  const slots = await Slot.find({ reservation: id }).sort({ hour: 1 }).lean();
  return { ...reservation, slots };
}

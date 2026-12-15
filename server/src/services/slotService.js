import mongoose from 'mongoose';
import Slot from '../models/Slot.js';
import { conflict } from '../lib/errors.js';
import { hourLabel } from '../lib/dates.js';

// Books one slot per hour for a reservation.
//
// How double-booking is prevented: the unique partial index on slots (court, date, hour, isActive:true)
// makes MongoDB itself reject a second active slot for the same court and hour, even if two requests
// arrive at the same instant. If any hour in the range fails, the hours that were inserted a moment ago
// are deleted again (compensating rollback) and a 409 names the hour that is taken.
//
// This works on a plain local MongoDB. If you later run MongoDB as a single-node replica set, this
// function is the only place that would change to use session.withTransaction().
//
//   reservationId: pre-generated ObjectId, created before the reservation document exists
//   rates: [{ hour, rate }] from lib/pricing.js ratesForRange()
export async function reserveSlots({ reservationId, courtId, courtName = 'this court', date, rates }) {
  const docs = rates.map(({ hour, rate }) => ({
    reservation: reservationId,
    court: courtId,
    date,
    hour,
    rate,
    isActive: true,
  }));
  try {
    await Slot.insertMany(docs, { ordered: true });
  } catch (err) {
    // Remove only the slots this attempt created.
    await Slot.deleteMany({ reservation: reservationId });
    if (err?.code === 11000 || err?.writeErrors?.some((w) => w.code === 11000)) {
      const taken = await Slot.findOne({
        court: courtId,
        date,
        isActive: true,
        hour: { $in: rates.map((r) => r.hour) },
      }).sort({ hour: 1 });
      const when = taken ? `${hourLabel(taken.hour)} is` : 'One of those hours is';
      throw conflict(`${when} already booked on ${courtName} for ${date}.`);
    }
    throw err;
  }
  return docs;
}

// Used when a booking attempt fails before its reservation exists: the slots have no owner, so remove them.
export async function discardSlots(reservationId) {
  await Slot.deleteMany({ reservation: reservationId });
}

// Cancelling frees the hours (isActive false) but keeps the rows as history.
export async function releaseSlots(reservationId) {
  await Slot.updateMany({ reservation: reservationId }, { isActive: false });
}

export const newId = () => new mongoose.Types.ObjectId();

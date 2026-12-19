import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import Reservation from '../models/Reservation.js';

const WALK_IN_NAME = 'Walk-in guest';

// One shared customer record for people who just show up. It is created on first use and brought back
// if someone removed it, so the Walk-in button always has a customer to attach the booking to.
export function getWalkInGuest() {
  return Customer.findOneAndUpdate(
    { fullName: WALK_IN_NAME },
    {
      $setOnInsert: { contactNumber: 'N/A', notes: 'Shared record for walk-in customers' }, // fullName comes from the filter
      $set: { isActive: true },
    },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
}

// ---------- booking history ----------

// The three numbers at the top of a customer's page, over ALL their bookings (not just the page being shown).
// Cancelled bookings do not count: they are not bookings that happened, and what was paid on them is a refund, not income.
//   bookings  how many bookings
//   paid      money received on them so far
//   owing     what is still unpaid (a booking never counts as owing less than 0)
// `row` is the single result of the grouping step below, or undefined when the customer has no counted bookings.
export function totalsFromGroup(row) {
  return { bookings: row?.bookings ?? 0, paid: row?.paid ?? 0, owing: row?.owing ?? 0 };
}

export async function bookingTotals(customerId) {
  const [row] = await Reservation.aggregate([
    // aggregate() does not cast ids like find() does, so the id is turned into an ObjectId here.
    { $match: { customer: new mongoose.Types.ObjectId(customerId), status: { $ne: 'cancelled' } } },
    {
      $group: {
        _id: null,
        bookings: { $sum: 1 },
        paid: { $sum: '$amountPaid' },
        owing: { $sum: { $max: [{ $subtract: ['$totalAmount', '$amountPaid'] }, 0] } },
      },
    },
  ]);
  return totalsFromGroup(row);
}

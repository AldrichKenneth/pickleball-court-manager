// The database half of `npm run reset`, kept apart from the prompts so it can be tested against a real (temporary) database.
//
// "Setup" is what an owner builds once and keeps: users, courts, settings and add-ons.
// "Activity" is what piles up from running the venue: bookings (with their payments), the booked hours, customers and
// the deletion log. A booking-only reset clears the activity and leaves the setup.

// models: { User, Court, Setting, AddonItem, Customer, Reservation, Slot, DeletionLog }
export async function countData(models) {
  const entries = await Promise.all(Object.entries(models).map(async ([name, model]) => [name, await model.estimatedDocumentCount()]));
  return Object.fromEntries(entries);
}

// Removes the activity and keeps the setup. The shared "Walk-in guest" customer is recreated by the caller.
export async function wipeActivity({ Reservation, Slot, Customer, DeletionLog }) {
  const [reservations, slots, customers, deletions] = await Promise.all([
    Reservation.deleteMany({}),
    Slot.deleteMany({}),
    Customer.deleteMany({}),
    DeletionLog.deleteMany({}),
  ]);
  return { reservations: reservations.deletedCount, slots: slots.deletedCount, customers: customers.deletedCount, deletions: deletions.deletedCount };
}

// A readable list for the confirmation prompt: "12 courts, 3,200 customers, ...".
export function describeCounts(counts, keepSetup) {
  const n = (v) => v.toLocaleString('en-PH');
  const activity = [
    `${n(counts.Reservation)} bookings`,
    `${n(counts.Slot)} booked hours`,
    `${n(counts.Customer)} customers`,
    `${n(counts.DeletionLog)} deletion log entries`,
  ];
  const setup = [`${n(counts.User)} users`, `${n(counts.Court)} courts`, `${n(counts.AddonItem)} add-ons`, 'the venue settings'];
  return keepSetup
    ? { gone: activity.join(', '), kept: setup.join(', ') }
    : { gone: [...activity, ...setup].join(', '), kept: null };
}

import Customer from '../models/Customer.js';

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

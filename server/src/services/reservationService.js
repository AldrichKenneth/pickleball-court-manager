// Everything that happens to a reservation after it is booked: payments, cancel, status, edits, list.
// Rules that need no database are exported as pure functions so they can be unit tested.
import Customer from '../models/Customer.js';
import AddonItem from '../models/AddonItem.js';
import DeletionLog from '../models/DeletionLog.js';
import Reservation from '../models/Reservation.js';
import Slot from '../models/Slot.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { hasStarted } from '../lib/dates.js';
import { peso } from '../lib/format.js';
import { summarizeMoney } from '../lib/payments.js';
import { releaseSlots } from './slotService.js';

// ---------- pure rules (unit tested without a database) ----------

// reserved -> completed / no_show / cancelled. Completed and no-show can be reopened after a mis-click.
// Cancelled is final: to play again, make a new booking (its hours were freed).
export const STATUS_TRANSITIONS = {
  reserved: ['completed', 'no_show', 'cancelled'],
  completed: ['reserved'],
  no_show: ['reserved'],
  cancelled: [],
};

const statusWord = { reserved: 'reserved', completed: 'completed', no_show: 'marked no-show', cancelled: 'cancelled' };

export function assertCanChangeStatus({ reservation, to, nowDate = new Date() }) {
  const allowed = STATUS_TRANSITIONS[reservation.status] ?? [];
  if (!allowed.includes(to)) {
    throw conflict(`This reservation is already ${statusWord[reservation.status]}, so it cannot be changed to ${statusWord[to]}.`);
  }
  if ((to === 'completed' || to === 'no_show') && !hasStarted(reservation.date, reservation.startHour, nowDate)) {
    throw badRequest('This reservation has not started yet, so it cannot be completed or marked no-show.');
  }
}

// The money a payment of `amount` would leave outstanding; throws if it is not allowed.
export function assertCanAddPayment({ reservation, amount }) {
  if (reservation.status === 'cancelled') {
    throw conflict('This reservation is cancelled and cannot take payments.');
  }
  const balance = reservation.totalAmount - reservation.amountPaid;
  if (amount > balance) {
    throw badRequest(
      balance === 0
        ? 'This reservation is already fully paid.'
        : `The payment (${peso(amount)}) is more than the balance (${peso(balance)}).`,
    );
  }
}

// Turns requested [{ item, qty }] into snapshots [{ item, name, qty, unitPrice }].
// An add-on that is already on the reservation keeps its original snapshot (so a later price change in the
// catalog never changes an old booking); anything new must be an active catalog item.
export function buildAddOns({ catalog, existing = [], requested = [] }) {
  const seen = new Set();
  return requested.map(({ item, qty }) => {
    if (seen.has(item)) throw badRequest('Each add-on can only appear once. Change its quantity instead.');
    seen.add(item);
    const kept = existing.find((a) => String(a.item) === String(item));
    if (kept) return { item: kept.item, name: kept.name, unitPrice: kept.unitPrice, qty };
    const found = catalog.find((c) => String(c._id) === String(item) && c.isActive);
    if (!found) throw badRequest('One of the add-ons does not exist or is no longer available.');
    return { item: found._id, name: found.name, unitPrice: found.unitPrice, qty };
  });
}

// Adds fields that the screens need but the database does not store.
export function withDerived(reservation, nowDate = new Date()) {
  const r = typeof reservation.toObject === 'function' ? reservation.toObject() : reservation;
  const cancelled = r.status === 'cancelled';
  return {
    ...r,
    balance: cancelled ? 0 : Math.max(r.totalAmount - r.amountPaid, 0),
    // Cancelled with money still on record: the venue owes it back. An admin voids the payment once refunded.
    refundDue: cancelled ? r.amountPaid : 0,
    // Lets the screen disable Completed / No-show with a reason instead of letting the click fail.
    started: hasStarted(r.date, r.startHour, nowDate),
  };
}

// ---------- database steps ----------

async function loadOrThrow(id) {
  const reservation = await Reservation.findById(id);
  if (!reservation) throw notFound('Reservation not found.');
  return reservation;
}

const slotTotalFor = async (id) => {
  const slots = await Slot.find({ reservation: id }).select('rate').lean();
  return slots.reduce((sum, s) => sum + s.rate, 0);
};

export async function getReservationDetails(id) {
  const reservation = await Reservation.findById(id)
    .populate('customer', 'fullName contactNumber email')
    .populate('court', 'name type')
    .populate('createdBy', 'name')
    .populate('payments.receivedBy', 'name')
    .lean();
  if (!reservation) throw notFound('Reservation not found.');
  const slots = await Slot.find({ reservation: id }).sort({ hour: 1 }).lean();
  return { ...withDerived(reservation), slots };
}

const RACED = 'This reservation was just changed by someone else. Reload and try again.';

// A change that recomputes the stored money (amountPaid, paymentStatus) is only safe if nothing money-related moved
// since it was read. This filter pins the state the new numbers were worked out from: if two payments arrive at the same
// moment, or a void lands between a read and a write, exactly one update matches and the other gets a 409 instead of
// silently overwriting it. (The collection has no version key, so the values themselves are the guard.)
const moneyState = (reservation) => ({
  amountPaid: reservation.amountPaid,
  totalAmount: reservation.totalAmount,
  payments: { $size: reservation.payments.length },
});

export async function addPayment({ id, input, user, nowDate = new Date() }) {
  const reservation = await loadOrThrow(id);
  assertCanAddPayment({ reservation, amount: input.amount });
  const payment = {
    amount: input.amount,
    method: input.method,
    referenceNo: input.referenceNo,
    paidAt: nowDate,
    receivedBy: user._id,
  };
  const money = summarizeMoney({ slotTotal: await slotTotalFor(id), addOns: reservation.addOns, payments: [...reservation.payments, payment] });
  // One atomic step: add the payment and set the new totals only if the money is still what we checked the balance against.
  const won = await Reservation.findOneAndUpdate(
    { _id: id, status: { $ne: 'cancelled' }, ...moneyState(reservation) },
    { $push: { payments: payment }, $set: money },
    { returnDocument: 'after' },
  );
  if (!won) throw conflict(RACED);
  return getReservationDetails(id);
}

export async function voidPayment({ id, paymentId, reason, user, nowDate = new Date() }) {
  const reservation = await loadOrThrow(id);
  const payment = reservation.payments.id(paymentId);
  if (!payment) throw notFound('Payment not found.');
  if (payment.voidedAt) throw conflict('That payment was already voided.');
  const after = reservation.payments.map((p) => (p._id.equals(payment._id) ? { amount: p.amount, voidedAt: nowDate } : p));
  const money = summarizeMoney({ slotTotal: await slotTotalFor(id), addOns: reservation.addOns, payments: after });
  const won = await Reservation.findOneAndUpdate(
    { _id: id, ...moneyState(reservation) },
    {
      $set: {
        ...money,
        'payments.$[p].voidedAt': nowDate,
        'payments.$[p].voidedBy': user._id,
        'payments.$[p].voidReason': reason,
      },
    },
    { returnDocument: 'after', arrayFilters: [{ 'p._id': payment._id }] },
  );
  if (!won) throw conflict(RACED);
  return getReservationDetails(id);
}

// Cancelling frees the hours so they can be booked again straight away. Payments stay on record:
// the reservation then shows "refund due" until an admin voids them after handing the money back.
export async function cancelReservation({ id, reason, nowDate = new Date() }) {
  const reservation = await loadOrThrow(id);
  assertCanChangeStatus({ reservation, to: 'cancelled', nowDate });
  // The status condition makes a double click or two screens racing safe: only one of them can win.
  const won = await Reservation.findOneAndUpdate(
    { _id: id, status: 'reserved' },
    { status: 'cancelled', cancelledAt: nowDate, cancelReason: reason },
    { returnDocument: 'after' },
  );
  if (!won) throw conflict(RACED);
  await releaseSlots(id);
  return getReservationDetails(id);
}

// Admin only (see routes/reservations.js). Removes the reservation, its payments and its hours for good, so it leaves
// every screen and report: Dashboard, Schedule, Reservations, Customers and Reports all read the reservation itself.
// A line in the deletion log keeps who removed what, and how much money was on it.
export async function deleteReservation({ id, reason = '', user, nowDate = new Date() }) {
  const reservation = await Reservation.findById(id).populate('customer', 'fullName').populate('court', 'name');
  if (!reservation) throw notFound('Reservation not found.');
  const activePayments = reservation.payments.filter((p) => !p.voidedAt);
  // Log first: if anything below fails, the trace exists and the delete can simply be retried.
  await DeletionLog.create({
    reservationCode: reservation.reservationCode,
    customerName: reservation.customer?.fullName ?? '',
    courtName: reservation.court?.name ?? '',
    date: reservation.date,
    startHour: reservation.startHour,
    endHour: reservation.endHour,
    status: reservation.status,
    totalAmount: reservation.totalAmount,
    amountPaid: reservation.amountPaid,
    paymentCount: activePayments.length,
    reason,
    deletedBy: user._id,
    deletedByName: user.name ?? '',
    deletedAt: nowDate,
  });
  await Slot.deleteMany({ reservation: id });
  await Reservation.deleteOne({ _id: id });
  return { deleted: true, reservationCode: reservation.reservationCode };
}

export async function listDeletions({ page = 1, limit = 20 }) {
  const [items, total] = await Promise.all([
    DeletionLog.find({}).sort({ deletedAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    DeletionLog.countDocuments({}),
  ]);
  return { items, total, page, limit };
}

export async function changeStatus({ id, status, nowDate = new Date() }) {
  const reservation = await loadOrThrow(id);
  assertCanChangeStatus({ reservation, to: status, nowDate });
  const won = await Reservation.findOneAndUpdate({ _id: id, status: reservation.status }, { status }, { returnDocument: 'after' });
  if (!won) throw conflict(RACED);
  return getReservationDetails(id);
}

// Edit notes and/or add-ons. The time, court and date cannot change here: cancel and rebook instead.
export async function updateReservation({ id, input }) {
  const reservation = await loadOrThrow(id);
  if (input.notes !== undefined) reservation.notes = input.notes;

  if (input.addOns !== undefined) {
    if (reservation.status !== 'reserved') {
      throw conflict(`Add-ons can only be changed while the reservation is reserved (this one is ${statusWord[reservation.status]}).`);
    }
    const catalog = await AddonItem.find({ _id: { $in: input.addOns.map((a) => a.item) } }).lean();
    reservation.addOns = buildAddOns({ catalog, existing: reservation.addOns, requested: input.addOns });
    const money = summarizeMoney({ slotTotal: await slotTotalFor(id), addOns: reservation.addOns, payments: reservation.payments });
    if (money.totalAmount < money.amountPaid) {
      throw badRequest(`That would make the total (${peso(money.totalAmount)}) lower than the ${peso(money.amountPaid)} already paid. Void a payment first.`);
    }
    Object.assign(reservation, money);
  }
  await reservation.save();
  return getReservationDetails(id);
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Filters: date (exact), from/to (inclusive range), court, customer, status, paymentStatus, search (code or name).
// The filter shared by the list screen and the CSV export, so both always show the same set of reservations.
async function reservationFilter(q) {
  const filter = {};
  if (q.date) filter.date = q.date;
  else if (q.from || q.to) filter.date = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
  if (q.court) filter.court = q.court;
  if (q.customer) filter.customer = q.customer;
  if (q.status) filter.status = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    const ids = await Customer.find({ fullName: rx }).distinct('_id');
    filter.$or = [{ reservationCode: rx }, { customer: { $in: ids } }];
  }
  return filter;
}

export async function listReservations(q) {
  const filter = await reservationFilter(q);
  const dir = q.order === 'asc' ? 1 : -1;
  const [items, total] = await Promise.all([
    Reservation.find(filter)
      .sort({ date: dir, startHour: dir })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .populate('customer', 'fullName contactNumber')
      .populate('court', 'name')
      .lean(),
    Reservation.countDocuments(filter),
  ]);
  return { items: items.map(withDerived), total, page: q.page, limit: q.limit };
}

export const MAX_EXPORT_ROWS = 10000;

// Every reservation matching the list filters (no paging), for the CSV export. Refuses huge exports instead of
// quietly cutting them off, so a file never looks complete when it is not.
export async function exportReservations(q) {
  const filter = await reservationFilter(q);
  const dir = q.order === 'asc' ? 1 : -1;
  const items = await Reservation.find(filter)
    .sort({ date: dir, startHour: dir })
    .limit(MAX_EXPORT_ROWS + 1)
    .populate('customer', 'fullName contactNumber')
    .populate('court', 'name')
    .lean();
  if (items.length > MAX_EXPORT_ROWS) {
    throw badRequest(`More than ${MAX_EXPORT_ROWS.toLocaleString('en-PH')} reservations match. Narrow the dates or filters and try again.`);
  }
  return items.map((r) => withDerived(r));
}

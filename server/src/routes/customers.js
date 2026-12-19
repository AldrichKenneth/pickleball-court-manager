import { Router } from 'express';
import { z } from 'zod';
import Customer from '../models/Customer.js';
import Reservation from '../models/Reservation.js';
import { validate } from '../middleware/validate.js';
import { idParams, pageQuery, text } from '../lib/schemas.js';
import { notFound } from '../lib/errors.js';
import { bookingTotals, getWalkInGuest } from '../services/customerService.js';
import { withDerived } from '../services/reservationService.js';

const router = Router(); // mounted behind requireAuth

export const NOTES_MAX = 120; // short on purpose: the notes show in the customers list

export const customerBody = z.object({
  fullName: text(80, 'the name').min(1, 'Enter a name.'),
  contactNumber: text(40, 'the contact number').min(1, 'Enter a contact number.'),
  email: z.union([z.literal(''), z.email('Enter a valid email.').max(254, 'Keep the email to 254 characters or fewer.')]).default(''),
  notes: z.string().trim().max(NOTES_MAX, `Notes can be up to ${NOTES_MAX} characters.`).default(''),
});
const listQuery = z.object({
  search: text(80, 'the search').optional(),
  includeInactive: z.enum(['true', 'false']).default('false'),
  ...pageQuery,
});

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

router.get('/', validate({ query: listQuery }), async (req, res) => {
  const { search, includeInactive, page, limit } = req.valid.query;
  const filter = includeInactive === 'true' ? {} : { isActive: true };
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ fullName: rx }, { contactNumber: rx }];
  }
  const [items, total] = await Promise.all([
    Customer.find(filter)
      .sort({ fullName: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Customer.countDocuments(filter),
  ]);
  // How many bookings each customer has (cancelled ones do not count).
  const counts = await Reservation.aggregate([
    { $match: { customer: { $in: items.map((c) => c._id) }, status: { $ne: 'cancelled' } } },
    { $group: { _id: '$customer', n: { $sum: 1 } } },
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.n]));
  res.json({ items: items.map((c) => ({ ...c.toObject(), bookingCount: byId.get(String(c._id)) ?? 0 })), total, page, limit });
});

// The shared record used by the Walk-in button. Must stay above '/:id' so it is not read as an id.
router.get('/walk-in', async (_req, res) => {
  res.json(await getWalkInGuest());
});

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  const customer = await Customer.findById(req.valid.params.id);
  if (!customer) throw notFound('Customer not found.');
  res.json(customer);
});

// One page of a customer's bookings, newest first. The Walk-in guest collects every walk-in, so this list can get very
// long. `totals` covers all of their bookings, not only this page, so the numbers on the customer's page stay right.
router.get('/:id/reservations', validate({ params: idParams, query: z.object(pageQuery) }), async (req, res) => {
  const { id } = req.valid.params;
  const { page, limit } = req.valid.query;
  const filter = { customer: id };
  const [items, total, totals] = await Promise.all([
    Reservation.find(filter)
      .populate('court', 'name')
      .sort({ date: -1, startHour: -1, _id: -1 }) // _id last, so two bookings at the same time never swap pages
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Reservation.countDocuments(filter),
    bookingTotals(id),
  ]);
  res.json({ items: items.map((r) => withDerived(r)), total, page, limit, totals });
});

router.post('/', validate({ body: customerBody }), async (req, res) => {
  res.status(201).json(await Customer.create(req.valid.body));
});

router.put('/:id', validate({ params: idParams, body: customerBody }), async (req, res) => {
  const customer = await Customer.findByIdAndUpdate(req.valid.params.id, req.valid.body, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!customer) throw notFound('Customer not found.');
  res.json(customer);
});

// Soft delete: booking history keeps pointing at this customer.
router.delete('/:id', validate({ params: idParams }), async (req, res) => {
  const customer = await Customer.findByIdAndUpdate(
    req.valid.params.id,
    { isActive: false },
    { returnDocument: 'after' },
  );
  if (!customer) throw notFound('Customer not found.');
  res.json({ message: 'Customer removed.', customer });
});

export default router;

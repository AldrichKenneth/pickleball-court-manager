import { Router } from 'express';
import { z } from 'zod';
import Customer from '../models/Customer.js';
import Reservation from '../models/Reservation.js';
import { validate } from '../middleware/validate.js';
import { idParams, pageQuery } from '../lib/schemas.js';
import { notFound } from '../lib/errors.js';
import { getWalkInGuest } from '../services/customerService.js';
import { withDerived } from '../services/reservationService.js';

const router = Router(); // mounted behind requireAuth

const customerBody = z.object({
  fullName: z.string().trim().min(1, 'Enter a name.'),
  contactNumber: z.string().trim().min(1, 'Enter a contact number.'),
  email: z.union([z.literal(''), z.email('Enter a valid email.')]).default(''),
  notes: z.string().trim().default(''),
});
const listQuery = z.object({
  search: z.string().trim().optional(),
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
  res.json({ items, total, page, limit });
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

router.get('/:id/reservations', validate({ params: idParams }), async (req, res) => {
  const items = await Reservation.find({ customer: req.valid.params.id })
    .populate('court', 'name')
    .sort({ date: -1, startHour: -1 })
    .lean();
  res.json({ items: items.map((r) => withDerived(r)) });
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

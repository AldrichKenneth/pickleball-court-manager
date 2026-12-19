import { Router } from 'express';
import { z } from 'zod';
import Court, { courtOrder } from '../models/Court.js';
import Reservation from '../models/Reservation.js';
import { validate } from '../middleware/validate.js';
import { adminOnly } from '../middleware/auth.js';
import { idParams, objectId, pesos, text } from '../lib/schemas.js';
import { assertCompleteOrder, nextSortOrder, orderOperations } from '../lib/courtOrder.js';
import { conflict, notFound } from '../lib/errors.js';

const router = Router(); // mounted behind requireAuth

export const courtBody = z.object({
  name: text(60, 'the court name').min(1, 'Enter a court name.'),
  type: z.enum(['indoor', 'outdoor']).default('outdoor'),
  status: z.enum(['active', 'maintenance']).default('active'),
  offPeakRate: pesos,
  peakRate: pesos,
  notes: text(300, 'the notes').default(''),
});
const listQuery = z.object({ status: z.enum(['active', 'maintenance']).optional() });
const orderBody = z.strictObject({ ids: z.array(objectId).min(1, 'Send the courts in the order you want.').max(500) });

router.get('/', validate({ query: listQuery }), async (req, res) => {
  const filter = req.valid.query.status ? { status: req.valid.query.status } : {};
  res.json({ items: await Court.find(filter).sort(courtOrder) });
});

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  const court = await Court.findById(req.valid.params.id);
  if (!court) throw notFound('Court not found.');
  res.json(court);
});

router.post('/', adminOnly, validate({ body: courtBody }), async (req, res) => {
  const existing = await Court.find().select('sortOrder').lean();
  res.status(201).json(await Court.create({ ...req.valid.body, sortOrder: nextSortOrder(existing) }));
});

// The admin drags courts into a new order. Declared before /:id so "order" is never read as an id.
router.put('/order', adminOnly, validate({ body: orderBody }), async (req, res) => {
  const { ids } = req.valid.body;
  const existing = await Court.find().select('_id').lean();
  assertCompleteOrder(existing.map((c) => c._id), ids);
  await Court.bulkWrite(orderOperations(ids));
  res.json({ items: await Court.find().sort(courtOrder) });
});

router.put('/:id', adminOnly, validate({ params: idParams, body: courtBody }), async (req, res) => {
  const court = await Court.findByIdAndUpdate(req.valid.params.id, req.valid.body, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!court) throw notFound('Court not found.');
  res.json(court);
});

router.delete('/:id', adminOnly, validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params;
  if (await Reservation.exists({ court: id })) {
    throw conflict('This court has reservations. Set it to maintenance instead of deleting it.');
  }
  const court = await Court.findByIdAndDelete(id);
  if (!court) throw notFound('Court not found.');
  res.json({ message: 'Court deleted.' });
});

export default router;

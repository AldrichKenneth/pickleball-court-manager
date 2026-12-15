import { Router } from 'express';
import { z } from 'zod';
import Court from '../models/Court.js';
import Reservation from '../models/Reservation.js';
import { validate } from '../middleware/validate.js';
import { adminOnly } from '../middleware/auth.js';
import { idParams, pesos } from '../lib/schemas.js';
import { conflict, notFound } from '../lib/errors.js';

const router = Router(); // mounted behind requireAuth

const courtBody = z.object({
  name: z.string().trim().min(1, 'Enter a court name.'),
  type: z.enum(['indoor', 'outdoor']).default('outdoor'),
  status: z.enum(['active', 'maintenance']).default('active'),
  offPeakRate: pesos,
  peakRate: pesos,
  notes: z.string().trim().default(''),
});
const listQuery = z.object({ status: z.enum(['active', 'maintenance']).optional() });

router.get('/', validate({ query: listQuery }), async (req, res) => {
  const filter = req.valid.query.status ? { status: req.valid.query.status } : {};
  res.json({ items: await Court.find(filter).sort({ name: 1 }) });
});

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  const court = await Court.findById(req.valid.params.id);
  if (!court) throw notFound('Court not found.');
  res.json(court);
});

router.post('/', adminOnly, validate({ body: courtBody }), async (req, res) => {
  res.status(201).json(await Court.create(req.valid.body));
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

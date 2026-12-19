import { Router } from 'express';
import { z } from 'zod';
import AddonItem from '../models/AddonItem.js';
import { validate } from '../middleware/validate.js';
import { adminOnly } from '../middleware/auth.js';
import { idParams, pesos, text } from '../lib/schemas.js';
import { notFound } from '../lib/errors.js';

const router = Router(); // mounted behind requireAuth

export const addonBody = z.object({
  name: text(60, 'the name').min(1, 'Enter a name.'),
  unitPrice: pesos,
  isActive: z.boolean().default(true),
});
const listQuery = z.object({ active: z.enum(['true', 'false']).optional() });

// An empty list is normal: it tells the booking screens to hide the add-ons section.
router.get('/', validate({ query: listQuery }), async (req, res) => {
  const { active } = req.valid.query;
  const filter = active === undefined ? {} : { isActive: active === 'true' };
  res.json({ items: await AddonItem.find(filter).sort({ name: 1 }) });
});

router.post('/', adminOnly, validate({ body: addonBody }), async (req, res) => {
  res.status(201).json(await AddonItem.create(req.valid.body));
});

// Changing the price never changes old bookings: each reservation keeps its own snapshot.
router.put('/:id', adminOnly, validate({ params: idParams, body: addonBody }), async (req, res) => {
  const item = await AddonItem.findByIdAndUpdate(req.valid.params.id, req.valid.body, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!item) throw notFound('Add-on not found.');
  res.json(item);
});

// Soft delete: the item stops being offered but old bookings still show it.
router.delete('/:id', adminOnly, validate({ params: idParams }), async (req, res) => {
  const item = await AddonItem.findByIdAndUpdate(req.valid.params.id, { isActive: false }, { returnDocument: 'after' });
  if (!item) throw notFound('Add-on not found.');
  res.json({ message: 'Add-on removed from the catalog.', item });
});

export default router;

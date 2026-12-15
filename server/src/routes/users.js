import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import User from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../lib/schemas.js';
import { notFound, badRequest } from '../lib/errors.js';

const router = Router(); // mounted behind requireAuth + adminOnly

const createBody = z.object({
  name: z.string().trim().min(1, 'Enter a name.'),
  username: z.string().trim().min(3, 'At least 3 characters.').toLowerCase(),
  password: z.string().min(8, 'Use at least 8 characters.'),
  role: z.enum(['admin', 'staff']).default('staff'),
});
const updateBody = z.object({
  name: z.string().trim().min(1).optional(),
  role: z.enum(['admin', 'staff']).optional(),
});
const statusBody = z.object({ isActive: z.boolean() });

router.get('/', async (_req, res) => {
  res.json({ items: await User.find().sort({ name: 1 }) });
});

router.post('/', validate({ body: createBody }), async (req, res) => {
  const { password, ...rest } = req.valid.body;
  const user = await User.create({ ...rest, passwordHash: await bcrypt.hash(password, 12) });
  res.status(201).json(user);
});

router.put('/:id', validate({ params: idParams, body: updateBody }), async (req, res) => {
  if (req.valid.params.id === String(req.user._id) && req.valid.body.role === 'staff') {
    throw badRequest('You cannot remove your own admin role.');
  }
  const user = await User.findByIdAndUpdate(req.valid.params.id, req.valid.body, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!user) throw notFound('User not found.');
  res.json(user);
});

router.patch('/:id/status', validate({ params: idParams, body: statusBody }), async (req, res) => {
  if (req.valid.params.id === String(req.user._id) && !req.valid.body.isActive) {
    throw badRequest('You cannot deactivate your own account.');
  }
  const user = await User.findByIdAndUpdate(req.valid.params.id, req.valid.body, { returnDocument: 'after' });
  if (!user) throw notFound('User not found.');
  res.json(user);
});

export default router;

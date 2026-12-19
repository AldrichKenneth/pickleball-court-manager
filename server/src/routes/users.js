import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import User from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../lib/schemas.js';
import { newPassword as password } from '../lib/passwordRules.js';
import { notFound, badRequest } from '../lib/errors.js';

const router = Router(); // mounted behind requireAuth + adminOnly

const name = z.string().trim().min(1, 'Enter a name.').max(80, 'Keep the name under 80 characters.');
const createBody = z.strictObject({
  name,
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'At least 3 characters.')
    .max(30, 'Keep the username under 30 characters.')
    .regex(/^[a-z0-9._-]+$/, 'Use letters, numbers, dots, dashes or underscores only.'),
  password,
  role: z.enum(['admin', 'staff']).default('staff'),
});
const updateBody = z
  .strictObject({
    name: name.optional(),
    role: z.enum(['admin', 'staff']).optional(),
  })
  .refine((b) => Object.keys(b).length > 0, 'Send a name or a role to change.');
const statusBody = z.strictObject({ isActive: z.boolean() });
const passwordBody = z.strictObject({ password });

router.get('/', async (_req, res) => {
  res.json({ items: await User.find().sort({ isActive: -1, name: 1 }) });
});

router.post('/', validate({ body: createBody }), async (req, res) => {
  const { password: plain, ...rest } = req.valid.body;
  const user = await User.create({ ...rest, passwordHash: await bcrypt.hash(plain, 12) });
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

// An admin sets a new password for someone who forgot theirs. People change their own through /auth/password.
router.post('/:id/password', validate({ params: idParams, body: passwordBody }), async (req, res) => {
  const user = await User.findById(req.valid.params.id);
  if (!user) throw notFound('User not found.');
  user.passwordHash = await bcrypt.hash(req.valid.body.password, 12);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1; // signs them out everywhere: they log in again with the new password
  await user.save();
  res.json({ message: `Password changed for ${user.name}.` });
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

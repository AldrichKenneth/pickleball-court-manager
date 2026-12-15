import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import User from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { clearAuthCookie, requireAuth, setAuthCookie, signToken } from '../middleware/auth.js';
import { HttpError, unauthorized } from '../lib/errors.js';

const router = Router();

// Stricter limit on login attempts than the global limiter.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many login attempts. Try again in a few minutes.', errors: [] },
});

const loginBody = z.object({
  username: z.string().trim().min(1, 'Enter your username.'),
  password: z.string().min(1, 'Enter your password.'),
});

router.post('/login', loginLimiter, validate({ body: loginBody }), async (req, res) => {
  const { username, password } = req.valid.body;
  const user = await User.findOne({ username: username.toLowerCase() });
  const ok = user && user.isActive && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw unauthorized('Wrong username or password.');
  const token = signToken(user);
  setAuthCookie(res, token);
  // The token is also returned so API clients can use it as a Bearer token if they prefer.
  res.json({ user, token });
});

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ message: 'Logged out.' });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

const passwordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Use at least 8 characters.'),
});

router.patch('/password', requireAuth, validate({ body: passwordBody }), async (req, res) => {
  const { currentPassword, newPassword } = req.valid.body;
  if (!(await bcrypt.compare(currentPassword, req.user.passwordHash))) {
    throw new HttpError(400, 'Current password is incorrect.');
  }
  req.user.passwordHash = await bcrypt.hash(newPassword, 12);
  await req.user.save();
  res.json({ message: 'Password changed.' });
});

export default router;

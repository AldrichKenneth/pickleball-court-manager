import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import User from '../models/User.js';
import { validate } from '../middleware/validate.js';
import { clearAuthCookie, requireAuth, setAuthCookie, signToken } from '../middleware/auth.js';
import { HttpError, unauthorized } from '../lib/errors.js';
import { newPassword as newPasswordRule } from '../lib/passwordRules.js';

const router = Router();

// Stricter limits on login attempts than the global limiter. Only FAILED attempts count (a successful login never uses
// up the allowance), so a busy venue where everyone logs in from the same router is not locked out by one mistyped password.
const tooMany = { message: 'Too many login attempts. Try again in a few minutes.', errors: [] };
const loginWindowMs = 15 * 60 * 1000;
const common = { windowMs: loginWindowMs, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true, message: tooMany };

// The username as typed, for counting only (the real check is in the handler): lower case, capped so a huge value cannot bloat the key.
const typedUsername = (req) => (typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase().slice(0, 60) : '');

// One person guessing at one account: 10 failures per username per device. Another username from the same device is not affected.
const loginLimiter = rateLimit({
  ...common,
  limit: 10,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${typedUsername(req)}`,
});

// One device trying many usernames: a looser cap on all its failures together.
const loginIpLimiter = rateLimit({
  ...common,
  limit: 100,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
});

const loginBody = z.object({
  username: z.string().trim().min(1, 'Enter your username.').max(60, 'That username is too long.'),
  password: z.string().min(1, 'Enter your password.').max(200, 'That password is too long.'),
});

router.post('/login', loginIpLimiter, loginLimiter, validate({ body: loginBody }), async (req, res) => {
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
  currentPassword: z.string().min(1, 'Enter your current password.').max(200, 'That password is too long.'),
  newPassword: newPasswordRule,
});

router.patch('/password', requireAuth, validate({ body: passwordBody }), async (req, res) => {
  const { currentPassword, newPassword } = req.valid.body;
  if (!(await bcrypt.compare(currentPassword, req.user.passwordHash))) {
    throw new HttpError(400, 'Current password is incorrect.');
  }
  req.user.passwordHash = await bcrypt.hash(newPassword, 12);
  req.user.tokenVersion = (req.user.tokenVersion ?? 0) + 1; // every other device is signed out
  await req.user.save();
  // This device stays logged in: it gets a cookie for the new version (the token is also returned for API clients).
  const token = signToken(req.user);
  setAuthCookie(res, token);
  res.json({ message: 'Password changed.', token });
});

export default router;

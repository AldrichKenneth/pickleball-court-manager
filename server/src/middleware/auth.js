import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import User from '../models/User.js';

export const COOKIE_NAME = 'pb_token';

export function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role, tv: user.tokenVersion ?? 0 }, env.jwtSecret, {
    expiresIn: `${env.jwtExpiresHours}h`,
  });
}

// HttpOnly cookie: JavaScript in the page cannot read it, which protects against token theft via XSS.
export function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProd,
    maxAge: env.jwtExpiresHours * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: 'lax', secure: env.isProd, path: '/' });
}

// Cookie first (browser), Bearer header second (handy for API clients).
function readToken(req) {
  if (req.cookies?.[COOKIE_NAME]) return req.cookies[COOKIE_NAME];
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : null;
}

export async function requireAuth(req, _res, next) {
  const token = readToken(req);
  if (!token) throw unauthorized();
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw unauthorized('Your session has expired. Please log in again.');
  }
  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) throw unauthorized('This account is not active.');
  // A password change bumps the user's tokenVersion, which signs out every cookie issued before it.
  // Cookies from before this field existed have no `tv` and count as version 0, so they work until the first change.
  if ((payload.tv ?? 0) !== (user.tokenVersion ?? 0)) throw unauthorized('Your session has expired. Please log in again.');
  req.user = user;
  next();
}

export const requireRole =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) throw forbidden();
    next();
  };

export const adminOnly = requireRole('admin');

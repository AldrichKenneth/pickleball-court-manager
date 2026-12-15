import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import env from './config/env.js';
import { requireAuth, adminOnly } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import courtRoutes from './routes/courts.js';
import customerRoutes from './routes/customers.js';
import settingsRoutes from './routes/settings.js';
import { planned } from './routes/planned.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  // Explicit origin plus credentials so the browser may send the login cookie. Never use "*" with cookies.
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => res.json({ ok: true }));

  app.use('/api/auth', authRoutes);

  // Everything below needs a logged-in user.
  const api = express.Router();
  api.use(requireAuth);
  api.use('/users', adminOnly, userRoutes);
  api.use('/courts', courtRoutes);
  api.use('/customers', customerRoutes);
  api.use('/settings', settingsRoutes);

  // Built on later days (see the project plan).
  api.use('/addons', planned(3, 'add-on catalog'));
  api.use('/schedule', planned(2, 'schedule grid'));
  api.use('/availability', planned(2, 'availability'));
  api.use('/reservations', planned(2, 'reservations'));
  api.use('/dashboard', planned(4, 'dashboard summary'));
  api.use('/reports', planned(4, 'reports'));

  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

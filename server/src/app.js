import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import './lib/zodMessages.js'; // friendly validation messages, applied to every Zod schema
import env from './config/env.js';
import { requireAuth, adminOnly } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import courtRoutes from './routes/courts.js';
import customerRoutes from './routes/customers.js';
import settingsRoutes from './routes/settings.js';
import scheduleRoutes from './routes/schedule.js';
import availabilityRoutes from './routes/availability.js';
import reservationRoutes from './routes/reservations.js';
import addonRoutes from './routes/addons.js';
import dashboardRoutes from './routes/dashboard.js';
import reportRoutes from './routes/reports.js';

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
  api.use('/schedule', scheduleRoutes);
  api.use('/availability', availabilityRoutes);
  api.use('/reservations', reservationRoutes);

  // Built on later days (see the project plan).
  api.use('/addons', addonRoutes);
  api.use('/dashboard', dashboardRoutes);
  api.use('/reports', reportRoutes);

  app.use('/api', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

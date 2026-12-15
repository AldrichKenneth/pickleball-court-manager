import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { manilaNow } from '../lib/dates.js';
import { defaultRange, revenueReport, unpaidReport, utilizationReport } from '../services/reportService.js';
import { realDate } from './schedule.js';

const router = Router(); // mounted behind requireAuth

const rangeOrder = (q) => !q.from || !q.to || q.from <= q.to;
const orderMessage = { path: ['from'], message: '"From" must be on or before "To".' };

const revenueQuery = z
  .object({ from: realDate.optional(), to: realDate.optional(), groupBy: z.enum(['day', 'month']).default('day') })
  .refine(rangeOrder, orderMessage);
const utilizationQuery = z.object({ from: realDate.optional(), to: realDate.optional() }).refine(rangeOrder, orderMessage);
const unpaidQuery = z.object({ date: realDate.optional(), limit: z.coerce.number().int().min(1).max(500).default(100) });

// Collected money per day or month. Defaults: the last 30 days (day) or the last 12 months (month).
router.get('/revenue', validate({ query: revenueQuery }), async (req, res) => {
  const { groupBy } = req.valid.query;
  const to = req.valid.query.to ?? manilaNow().date;
  const from = req.valid.query.from ?? defaultRange({ groupBy, to }).from;
  res.json(await revenueReport({ from, to, groupBy }));
});

// Booked hours / available hours per court. Defaults to today.
router.get('/utilization', validate({ query: utilizationQuery }), async (req, res) => {
  const today = manilaNow().date;
  const to = req.valid.query.to ?? req.valid.query.from ?? today;
  res.json(await utilizationReport({ from: req.valid.query.from ?? to, to }));
});

// Unpaid and partial bookings, plus refunds due. `date` (default today) decides what counts as overdue.
router.get('/unpaid', validate({ query: unpaidQuery }), async (req, res) => {
  res.json(await unpaidReport({ today: req.valid.query.date ?? manilaNow().date, limit: req.valid.query.limit }));
});

export default router;

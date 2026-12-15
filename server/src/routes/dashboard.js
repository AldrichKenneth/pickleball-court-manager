import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { manilaNow } from '../lib/dates.js';
import { dashboardSummary } from '../services/reportService.js';
import { realDate } from './schedule.js';

const router = Router(); // mounted behind requireAuth

router.get('/summary', validate({ query: z.object({ date: realDate.optional() }) }), async (req, res) => {
  res.json(await dashboardSummary({ date: req.valid.query.date ?? manilaNow().date }));
});

export default router;

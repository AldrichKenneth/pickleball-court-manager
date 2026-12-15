import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { dateString } from '../lib/schemas.js';
import { isValidDateString, manilaNow } from '../lib/dates.js';
import { loadDay } from '../services/scheduleService.js';

const router = Router(); // mounted behind requireAuth

export const realDate = dateString.refine(isValidDateString, 'Not a real date.');
const query = z.object({ date: realDate.optional() });

// The grid: every court, every hour, with its state. Defaults to today in Manila.
router.get('/', validate({ query }), async (req, res) => {
  const nowDate = new Date();
  const date = req.valid.query.date ?? manilaNow(nowDate).date;
  res.json(await loadDay(date, nowDate));
});

export default router;

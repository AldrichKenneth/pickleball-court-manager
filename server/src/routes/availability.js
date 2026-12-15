import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { objectId } from '../lib/schemas.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { hourLabel, manilaNow } from '../lib/dates.js';
import { availabilityForCourt, loadDay, pickWalkInCourt } from '../services/scheduleService.js';
import { getWalkInGuest } from '../services/customerService.js';
import { realDate } from './schedule.js';

const router = Router(); // mounted behind requireAuth

const query = z.object({ date: realDate.optional(), court: objectId });

// Free hours for one court on one date (used by the booking drawer).
router.get('/', validate({ query }), async (req, res) => {
  const nowDate = new Date();
  const date = req.valid.query.date ?? manilaNow(nowDate).date;
  const day = await loadDay(date, nowDate);
  const court = day.courts.find((c) => String(c._id) === req.valid.query.court);
  if (!court) throw notFound('Court not found.');
  res.json({
    date,
    now: day.now,
    court: { _id: court._id, name: court.name, type: court.type, status: court.status },
    ...availabilityForCourt(court),
  });
});

// Walk-in shortcut: today, the current hour, the first free court, and the shared "Walk-in guest" customer.
router.get('/walk-in', async (_req, res) => {
  const nowDate = new Date();
  const day = await loadDay(manilaNow(nowDate).date, nowDate);
  const pick = pickWalkInCourt(day);
  if (pick.reason === 'closed') {
    throw badRequest(
      `The venue is closed right now. Hours are ${hourLabel(day.settings.openHour)} to ${hourLabel(day.settings.closeHour)}.`,
    );
  }
  if (pick.reason === 'full') throw conflict(`No court is free at ${hourLabel(pick.hour)}.`);
  res.json({
    date: day.date,
    startHour: pick.hour,
    endHour: pick.hour + 1,
    court: { _id: pick.court._id, name: pick.court.name, type: pick.court.type },
    customer: await getWalkInGuest(),
  });
});

export default router;

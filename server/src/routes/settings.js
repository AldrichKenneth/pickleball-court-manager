import { Router } from 'express';
import { z } from 'zod';
import Setting from '../models/Setting.js';
import { validate } from '../middleware/validate.js';
import { adminOnly } from '../middleware/auth.js';
import { assertHoursChangeAllowed } from '../services/settingsService.js';

const router = Router(); // mounted behind requireAuth

const hour = (max) => z.number().int().min(0).max(max);
// A required one-line detail (trimmed, 1–120 characters). Links are free text: no URL check beyond the length.
const detail = (what) => z.string().trim().min(1, `Enter ${what}.`).max(120, `Keep ${what} under 120 characters.`);
const settingsBody = z
  .object({
    venueName: z.string().trim().min(1, 'Enter a venue name.').max(120, 'Keep the venue name under 120 characters.'),
    venueAddress: detail('the address'),
    contactNumber: detail('a contact number'),
    facebookPage: detail('the Facebook page'),
    bookingLink: detail('a booking link'),
    openHour: hour(23),
    closeHour: hour(24),
    peakStartHour: hour(23),
    peakEndHour: hour(24),
  })
  .refine((s) => s.openHour < s.closeHour, { path: ['closeHour'], message: 'Closing must be after opening.' })
  .refine((s) => s.peakStartHour < s.peakEndHour, { path: ['peakEndHour'], message: 'Peak end must be after peak start.' });

router.get('/', async (_req, res) => {
  res.json(await Setting.getMain());
});

router.put('/', adminOnly, validate({ body: settingsBody }), async (req, res) => {
  // Shortening the day must not strand bookings outside the new hours (409 names them).
  await assertHoursChangeAllowed(req.valid.body);
  const settings = await Setting.findOneAndUpdate({ key: 'main' }, req.valid.body, {
    upsert: true,
    returnDocument: 'after',
    runValidators: true,
    setDefaultsOnInsert: true,
  });
  res.json(settings);
});

export default router;

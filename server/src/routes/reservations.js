import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { idParams, objectId, pesos } from '../lib/schemas.js';
import { createReservation, getReservationDetails } from '../services/bookingService.js';
import { planned } from './planned.js';
import { realDate } from './schedule.js';

const router = Router(); // mounted behind requireAuth

const hour = (min, max) =>
  z.number({ error: 'Enter an hour.' }).int('Use a whole hour.').min(min, `Use ${min} to ${max}.`).max(max, `Use ${min} to ${max}.`);

const paymentBody = z.strictObject({
  amount: pesos.min(1, 'A deposit must be at least ₱1.'),
  method: z.enum(['cash', 'gcash', 'other']).default('cash'),
  referenceNo: z.string().trim().default(''),
});

// strictObject: unknown fields are rejected instead of silently ignored (add-ons arrive on Day 3).
const createBody = z
  .strictObject({
    customer: objectId,
    court: objectId,
    date: realDate,
    startHour: hour(0, 23),
    endHour: hour(1, 24),
    payment: paymentBody.optional(),
    notes: z.string().trim().default(''),
  })
  .refine((b) => b.endHour > b.startHour, { path: ['endHour'], message: 'End hour must be after the start hour.' });

router.post('/', validate({ body: createBody }), async (req, res) => {
  const reservation = await createReservation({ input: req.valid.body, user: req.user });
  res.status(201).json(reservation);
});

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json(await getReservationDetails(req.valid.params.id));
});

// List, edit, cancel, status and payment routes are built on Day 3.
router.use(planned(3, 'reservation list, edit, cancel, status and payments'));

export default router;

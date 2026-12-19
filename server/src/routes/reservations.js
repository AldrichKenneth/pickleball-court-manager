import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { adminOnly } from '../middleware/auth.js';
import { idParams, objectId, pageQuery, pesos, text } from '../lib/schemas.js';
import { createReservation } from '../services/bookingService.js';
import {
  addPayment,
  cancelReservation,
  changeStatus,
  deleteReservation,
  exportReservations,
  getReservationDetails,
  listDeletions,
  listReservations,
  updateReservation,
  voidPayment,
} from '../services/reservationService.js';
import { csvFilename, sendCsv, toCsv } from '../lib/csv.js';
import { reservationColumns } from '../lib/exportRows.js';
import { manilaNow } from '../lib/dates.js';
import { realDate } from './schedule.js';

const router = Router(); // mounted behind requireAuth

const hour = (min, max) =>
  z.number({ error: 'Enter an hour.' }).int('Use a whole hour.').min(min, `Use ${min} to ${max}.`).max(max, `Use ${min} to ${max}.`);

export const BOOKING_NOTES_MAX = 300; // booking notes
export const REASON_MAX = 200; // cancel, void and delete reasons

export const paymentBody = z.strictObject({
  amount: pesos.min(1, 'A payment must be at least ₱1.'),
  method: z.enum(['cash', 'gcash', 'other']).default('cash'),
  referenceNo: text(60, 'the reference number').default(''),
});

const addOnLines = z
  .array(
    z.strictObject({
      item: objectId,
      qty: z.number({ error: 'Enter a quantity.' }).int('Use a whole number.').min(1, 'Quantity must be at least 1.').max(99),
    }),
  )
  .max(20);

// strictObject: unknown fields are rejected instead of silently ignored.
export const createBody = z
  .strictObject({
    customer: objectId,
    court: objectId,
    date: realDate,
    startHour: hour(0, 23),
    endHour: hour(1, 24),
    payment: paymentBody.optional(),
    addOns: addOnLines.default([]),
    notes: text(BOOKING_NOTES_MAX, 'the notes').default(''),
  })
  .refine((b) => b.endHour > b.startHour, { path: ['endHour'], message: 'End hour must be after the start hour.' });

export const updateBody = z
  .strictObject({ notes: text(BOOKING_NOTES_MAX, 'the notes').optional(), addOns: addOnLines.optional() })
  .refine((b) => b.notes !== undefined || b.addOns !== undefined, { message: 'Send notes, add-ons, or both.' });

const listQuery = z.object({
  date: realDate.optional(),
  from: realDate.optional(),
  to: realDate.optional(),
  court: objectId.optional(),
  customer: objectId.optional(),
  status: z.enum(['reserved', 'completed', 'no_show', 'cancelled']).optional(),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(),
  search: z.string().trim().max(80).optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  ...pageQuery,
});

// The export takes the same filters as the list, minus paging.
const { page: _page, limit: _limit, ...exportFilters } = listQuery.shape;
const exportQuery = z.object(exportFilters);

// Why a booking was cancelled, a payment voided or a booking deleted. Optional.
export const reasonBody = z.strictObject({ reason: text(REASON_MAX, 'the reason').default('') }).prefault({});

const paymentParams = z.object({ id: objectId, paymentId: objectId });

router.get('/', validate({ query: listQuery }), async (req, res) => {
  res.json(await listReservations(req.valid.query));
});

// Admin only. Declared before /:id so "export" is not read as an id.
router.get('/export', adminOnly, validate({ query: exportQuery }), async (req, res) => {
  const q = req.valid.query;
  const items = await exportReservations(q);
  const range = q.date ?? (q.from || q.to ? `${q.from ?? 'start'}_to_${q.to ?? 'latest'}` : manilaNow().date);
  sendCsv(res, csvFilename('reservations', range), toCsv(reservationColumns, items));
});

// Admin only. Declared before /:id so "deletions" is not read as an id.
router.get('/deletions', adminOnly, validate({ query: z.object({ ...pageQuery }) }), async (req, res) => {
  res.json(await listDeletions(req.valid.query));
});

router.post('/', validate({ body: createBody }), async (req, res) => {
  res.status(201).json(await createReservation({ input: req.valid.body, user: req.user }));
});

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json(await getReservationDetails(req.valid.params.id));
});

router.put('/:id', validate({ params: idParams, body: updateBody }), async (req, res) => {
  res.json(await updateReservation({ id: req.valid.params.id, input: req.valid.body }));
});

router.patch(
  '/:id/cancel',
  validate({ params: idParams, body: reasonBody }),
  async (req, res) => {
    res.json(await cancelReservation({ id: req.valid.params.id, reason: req.valid.body.reason }));
  },
);

// completed or no_show once the booking has started; "reserved" reopens one of those after a mis-click.
router.patch(
  '/:id/status',
  validate({ params: idParams, body: z.strictObject({ status: z.enum(['completed', 'no_show', 'reserved']) }) }),
  async (req, res) => {
    res.json(await changeStatus({ id: req.valid.params.id, status: req.valid.body.status }));
  },
);

router.post('/:id/payments', validate({ params: idParams, body: paymentBody }), async (req, res) => {
  res.status(201).json(await addPayment({ id: req.valid.params.id, input: req.valid.body, user: req.user }));
});

// Admin only: voiding changes the money on record. Also how a refund is recorded after a cancellation.
router.delete(
  '/:id/payments/:paymentId',
  adminOnly,
  validate({ params: paymentParams, body: reasonBody }),
  async (req, res) => {
    const { id, paymentId } = req.valid.params;
    res.json(await voidPayment({ id, paymentId, reason: req.valid.body.reason, user: req.user }));
  },
);

// Admin only: removes a reservation and its payments for good (for test data and staff mistakes) and logs it.
router.delete(
  '/:id',
  adminOnly,
  validate({ params: idParams, body: reasonBody }),
  async (req, res) => {
    res.json(await deleteReservation({ id: req.valid.params.id, reason: req.valid.body.reason, user: req.user }));
  },
);

export default router;

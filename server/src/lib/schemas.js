import { z } from 'zod';

export const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id.');
export const idParams = z.object({ id: objectId });

// Whole pesos only (see the money note in the README).
export const pesos = z.number({ error: 'Enter an amount.' }).int('Use whole pesos.').min(0, 'Cannot be negative.');

// Free text typed by a person: trimmed, with a ceiling so one request can never store a novel. `what` reads in a
// sentence ("the court name"). Add .min(1, ...) for a required field, .default('') for an optional one.
export const text = (max, what) => z.string().trim().max(max, `Keep ${what} to ${max} characters or fewer.`);

export const pageQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.');

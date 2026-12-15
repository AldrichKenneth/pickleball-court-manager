import { z } from 'zod';

export const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id.');
export const idParams = z.object({ id: objectId });

// Whole pesos only (see the money note in the README).
export const pesos = z.number({ error: 'Enter an amount.' }).int('Use whole pesos.').min(0, 'Cannot be negative.');

export const pageQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD.');

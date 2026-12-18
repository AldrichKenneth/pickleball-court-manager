// Rules for reordering courts. Pure, so they are unit tested without a database.
import { badRequest, conflict } from './errors.js';

// The new order must list every existing court exactly once. If someone added or removed a court in the meantime
// the lists no longer match: refuse instead of guessing, so a stale screen can never scramble the order.
export function assertCompleteOrder(existingIds, orderedIds) {
  const wanted = orderedIds.map(String);
  if (new Set(wanted).size !== wanted.length) throw badRequest('Each court can only appear once in the order.');
  const have = new Set(existingIds.map(String));
  const same = have.size === wanted.length && wanted.every((id) => have.has(id));
  if (!same) throw conflict('The list of courts has changed. Refresh the page and try again.');
}

// bulkWrite operations: position 0, 1, 2 ... in the order given.
export const orderOperations = (orderedIds) =>
  orderedIds.map((id, index) => ({ updateOne: { filter: { _id: id }, update: { $set: { sortOrder: index } } } }));

// A new court goes to the end. Courts that were never reordered have no number, which counts as "before 0".
export const nextSortOrder = (courts) => courts.reduce((max, c) => Math.max(max, c.sortOrder ?? -1), -1) + 1;

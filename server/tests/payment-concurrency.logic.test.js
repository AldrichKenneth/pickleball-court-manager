// Payments are recorded with one conditional update, so two payments at the same moment cannot both win.
// The models are replaced with stubs here (no database); the real race is covered in reservations.db.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ doc: null, updateResult: null, update: null }));

// Awaitable like a Mongoose query, and chainable (.populate().lean()).
const query = (value) => {
  const q = { populate: () => q, select: () => q, sort: () => q, lean: async () => value, then: (ok, fail) => Promise.resolve(value).then(ok, fail) };
  return q;
};

vi.mock('../src/models/Reservation.js', () => ({
  default: {
    findById: () => query(h.doc),
    findOneAndUpdate: (...args) => {
      h.update(...args);
      return Promise.resolve(h.updateResult);
    },
  },
}));
vi.mock('../src/models/Slot.js', () => ({ default: { find: () => query([{ rate: 300 }, { rate: 300 }]) } }));
vi.mock('../src/models/Customer.js', () => ({ default: {} }));
vi.mock('../src/models/AddonItem.js', () => ({ default: {} }));
vi.mock('../src/models/DeletionLog.js', () => ({ default: {} }));
vi.mock('../src/services/slotService.js', () => ({ releaseSlots: async () => {} }));

const { addPayment, voidPayment } = await import('../src/services/reservationService.js');

const oid = (c) => ({ toString: () => c.repeat(24), equals(o) { return String(o) === c.repeat(24); } });
const user = { _id: 'u1' };
const fresh = (over = {}) => ({
  _id: 'r1',
  status: 'reserved',
  date: '2099-01-01',
  startHour: 18,
  totalAmount: 600,
  amountPaid: 0,
  payments: [],
  addOns: [],
  ...over,
});

beforeEach(() => {
  h.doc = fresh();
  h.updateResult = null;
  h.update = vi.fn();
});

describe('addPayment', () => {
  it('rejects with 409 when the conditional update matches nothing (someone else paid first)', async () => {
    await expect(addPayment({ id: 'r1', input: { amount: 400, method: 'cash', referenceNo: '' }, user })).rejects.toMatchObject({ status: 409 });
    expect(h.update).toHaveBeenCalledTimes(1);
  });

  it('only updates if the money is still what the balance check read', async () => {
    h.doc = fresh({ amountPaid: 200, payments: [{ _id: oid('a'), amount: 200 }] });
    await addPayment({ id: 'r1', input: { amount: 100, method: 'cash', referenceNo: '' }, user }).catch(() => {});
    const [filter] = h.update.mock.calls[0];
    expect(filter).toMatchObject({ _id: 'r1', amountPaid: 200, totalAmount: 600, status: { $ne: 'cancelled' }, payments: { $size: 1 } });
  });

  it('pushes the payment and sets the recomputed totals in the same update, then returns the reservation', async () => {
    h.updateResult = fresh();
    const out = await addPayment({ id: 'r1', input: { amount: 250, method: 'gcash', referenceNo: 'GC1' }, user, nowDate: new Date('2026-01-01T00:00:00Z') });
    const [, update] = h.update.mock.calls[0];
    expect(update.$push.payments).toMatchObject({ amount: 250, method: 'gcash', referenceNo: 'GC1', receivedBy: 'u1' });
    expect(update.$set).toMatchObject({ amountPaid: 250, totalAmount: 600, paymentStatus: 'partial' });
    expect(out._id).toBe('r1');
  });

  it('still refuses a payment above the balance before touching the database', async () => {
    await expect(addPayment({ id: 'r1', input: { amount: 700, method: 'cash', referenceNo: '' }, user })).rejects.toMatchObject({ status: 400 });
    expect(h.update).not.toHaveBeenCalled();
  });
});

describe('voidPayment', () => {
  it('rejects with 409 when the reservation changed since it was read', async () => {
    h.doc = fresh({ amountPaid: 300, payments: [{ _id: oid('a'), amount: 300 }] });
    h.doc.payments.id = () => h.doc.payments[0];
    await expect(voidPayment({ id: 'r1', paymentId: 'a'.repeat(24), reason: 'Refunded', user })).rejects.toMatchObject({ status: 409 });
    const [filter, update] = h.update.mock.calls[0];
    expect(filter).toMatchObject({ amountPaid: 300, payments: { $size: 1 } });
    expect(update.$set).toMatchObject({ amountPaid: 0, paymentStatus: 'unpaid', 'payments.$[p].voidReason': 'Refunded' });
  });
});

// Lifecycle rules that need no database: status changes, payments, add-on snapshots and money totals.
import { describe, it, expect } from 'vitest';
import {
  assertCanAddPayment,
  assertCanChangeStatus,
  buildAddOns,
  withDerived,
} from '../src/services/reservationService.js';
import { paymentStatusFor, sumPayments, summarizeMoney } from '../src/lib/payments.js';
import { hasStarted } from '../src/lib/dates.js';

// 2026-12-15 10:15 UTC = 6:15 PM in Manila
const now = new Date('2026-12-15T10:15:00Z');
const res = (over = {}) => ({ status: 'reserved', date: '2026-12-15', startHour: 17, totalAmount: 900, amountPaid: 0, ...over });
const statusOf = (fn) => {
  try {
    fn();
    return 200;
  } catch (e) {
    return e.status;
  }
};

describe('hasStarted', () => {
  it('is false for the future, true once the first hour begins, true for the past', () => {
    expect(hasStarted('2026-12-16', 6, now)).toBe(false);
    expect(hasStarted('2026-12-15', 19, now)).toBe(false);
    expect(hasStarted('2026-12-15', 18, now)).toBe(true); // the current hour has begun
    expect(hasStarted('2026-12-15', 17, now)).toBe(true);
    expect(hasStarted('2026-12-14', 22, now)).toBe(true);
  });
});

describe('status changes', () => {
  it('lets a started reservation be completed or marked no-show', () => {
    expect(statusOf(() => assertCanChangeStatus({ reservation: res(), to: 'completed', nowDate: now }))).toBe(200);
    expect(statusOf(() => assertCanChangeStatus({ reservation: res(), to: 'no_show', nowDate: now }))).toBe(200);
  });
  it('blocks completed / no-show before the start time (400)', () => {
    const future = res({ startHour: 20 });
    expect(statusOf(() => assertCanChangeStatus({ reservation: future, to: 'completed', nowDate: now }))).toBe(400);
    expect(statusOf(() => assertCanChangeStatus({ reservation: future, to: 'no_show', nowDate: now }))).toBe(400);
  });
  it('still allows cancelling a future reservation', () => {
    expect(statusOf(() => assertCanChangeStatus({ reservation: res({ startHour: 20 }), to: 'cancelled', nowDate: now }))).toBe(200);
  });
  it('allows reopening completed and no-show reservations', () => {
    expect(statusOf(() => assertCanChangeStatus({ reservation: res({ status: 'completed' }), to: 'reserved', nowDate: now }))).toBe(200);
    expect(statusOf(() => assertCanChangeStatus({ reservation: res({ status: 'no_show' }), to: 'reserved', nowDate: now }))).toBe(200);
  });
  it('treats cancelled as final (409)', () => {
    for (const to of ['reserved', 'completed', 'no_show', 'cancelled']) {
      expect(statusOf(() => assertCanChangeStatus({ reservation: res({ status: 'cancelled' }), to, nowDate: now }))).toBe(409);
    }
  });
  it('cannot cancel a completed reservation, or complete one twice (409)', () => {
    expect(statusOf(() => assertCanChangeStatus({ reservation: res({ status: 'completed' }), to: 'cancelled', nowDate: now }))).toBe(409);
    expect(statusOf(() => assertCanChangeStatus({ reservation: res({ status: 'completed' }), to: 'completed', nowDate: now }))).toBe(409);
  });
});

describe('payment status transitions', () => {
  it('moves through unpaid, partial, paid as money arrives and is voided', () => {
    const pay = (amount, voided = false) => ({ amount, ...(voided && { voidedAt: new Date() }) });
    const state = (payments) => summarizeMoney({ slotTotal: 900, addOns: [], payments });
    expect(state([])).toEqual({ totalAmount: 900, amountPaid: 0, paymentStatus: 'unpaid' });
    expect(state([pay(300)])).toMatchObject({ amountPaid: 300, paymentStatus: 'partial' });
    expect(state([pay(300), pay(600)])).toMatchObject({ amountPaid: 900, paymentStatus: 'paid' });
    expect(state([pay(300), pay(600, true)])).toMatchObject({ amountPaid: 300, paymentStatus: 'partial' }); // void
    expect(state([pay(300, true)])).toMatchObject({ amountPaid: 0, paymentStatus: 'unpaid' });
  });
  it('sums only payments that are not voided', () => {
    expect(sumPayments([{ amount: 100 }, { amount: 50, voidedAt: new Date() }, { amount: 25 }])).toBe(125);
    expect(sumPayments(undefined)).toBe(0);
  });
  it('adding an add-on to a fully paid booking makes it partial again', () => {
    const addOns = [{ qty: 2, unitPrice: 100 }];
    expect(summarizeMoney({ slotTotal: 900, addOns, payments: [{ amount: 900 }] })).toEqual({
      totalAmount: 1100,
      amountPaid: 900,
      paymentStatus: 'partial',
    });
  });
  it('paymentStatusFor handles the edges', () => {
    expect(paymentStatusFor(900, 901)).toBe('paid');
    expect(paymentStatusFor(0, 0)).toBe('paid');
  });
});

describe('adding a payment', () => {
  it('accepts up to the balance and rejects more (400)', () => {
    const r = res({ totalAmount: 900, amountPaid: 300 });
    expect(statusOf(() => assertCanAddPayment({ reservation: r, amount: 600 }))).toBe(200);
    expect(statusOf(() => assertCanAddPayment({ reservation: r, amount: 601 }))).toBe(400);
    expect(() => assertCanAddPayment({ reservation: r, amount: 601 })).toThrowError(/more than the balance \(₱600\)/);
  });
  it('rejects any payment on a fully paid reservation (400)', () => {
    const r = res({ totalAmount: 900, amountPaid: 900 });
    expect(() => assertCanAddPayment({ reservation: r, amount: 1 })).toThrowError(/already fully paid/);
  });
  it('rejects payments on a cancelled reservation (409)', () => {
    expect(statusOf(() => assertCanAddPayment({ reservation: res({ status: 'cancelled' }), amount: 100 }))).toBe(409);
  });
  it('still allows paying a completed or no-show reservation', () => {
    expect(statusOf(() => assertCanAddPayment({ reservation: res({ status: 'completed' }), amount: 100 }))).toBe(200);
    expect(statusOf(() => assertCanAddPayment({ reservation: res({ status: 'no_show' }), amount: 100 }))).toBe(200);
  });
});

describe('buildAddOns', () => {
  const paddle = { _id: 'p1', name: 'Paddle rental', unitPrice: 100, isActive: true };
  const ball = { _id: 'b1', name: 'Ball rental', unitPrice: 50, isActive: true };
  const old = { _id: 'o1', name: 'Old item', unitPrice: 75, isActive: false };

  it('snapshots name and price from the catalog', () => {
    expect(buildAddOns({ catalog: [paddle, ball], requested: [{ item: 'p1', qty: 2 }] })).toEqual([
      { item: 'p1', name: 'Paddle rental', unitPrice: 100, qty: 2 },
    ]);
  });
  it('rejects unknown and deactivated items (400)', () => {
    expect(statusOf(() => buildAddOns({ catalog: [paddle], requested: [{ item: 'zzz', qty: 1 }] }))).toBe(400);
    expect(statusOf(() => buildAddOns({ catalog: [old], requested: [{ item: 'o1', qty: 1 }] }))).toBe(400);
  });
  it('rejects the same item twice (400)', () => {
    expect(statusOf(() => buildAddOns({ catalog: [paddle], requested: [{ item: 'p1', qty: 1 }, { item: 'p1', qty: 2 }] }))).toBe(400);
  });
  it('keeps the old snapshot price when the catalog price changed or the item was deactivated', () => {
    const existing = [{ item: 'o1', name: 'Old item', unitPrice: 60, qty: 1 }];
    const out = buildAddOns({ catalog: [old], existing, requested: [{ item: 'o1', qty: 3 }] });
    expect(out).toEqual([{ item: 'o1', name: 'Old item', unitPrice: 60, qty: 3 }]);
  });
  it('an empty request clears all add-ons', () => {
    expect(buildAddOns({ catalog: [paddle], existing: [{ item: 'p1', name: 'x', unitPrice: 1, qty: 1 }], requested: [] })).toEqual([]);
  });
});

describe('withDerived', () => {
  it('computes balance for live reservations and refund due for cancelled ones', () => {
    expect(withDerived(res({ totalAmount: 900, amountPaid: 300 }))).toMatchObject({ balance: 600, refundDue: 0 });
    expect(withDerived(res({ status: 'cancelled', totalAmount: 900, amountPaid: 300 }))).toMatchObject({ balance: 0, refundDue: 300 });
    expect(withDerived(res({ status: 'cancelled', amountPaid: 0 }))).toMatchObject({ refundDue: 0 });
  });
  it('reports whether the booking has started, for disabling buttons', () => {
    expect(withDerived(res({ startHour: 17 }), now).started).toBe(true);
    expect(withDerived(res({ startHour: 20 }), now).started).toBe(false);
  });
});

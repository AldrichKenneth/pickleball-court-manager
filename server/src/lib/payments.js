// unpaid: nothing received, partial: some received, paid: the total is covered.
export function paymentStatusFor(totalAmount, amountPaid) {
  if (totalAmount <= 0 || amountPaid >= totalAmount) return 'paid';
  if (amountPaid > 0) return 'partial';
  return 'unpaid';
}

// Voided payments stay on record but do not count.
export const sumPayments = (payments = []) => payments.filter((p) => !p.voidedAt).reduce((sum, p) => sum + p.amount, 0);

export const addOnsTotal = (addOns = []) => addOns.reduce((sum, a) => sum + a.qty * a.unitPrice, 0);

// Everything money-related that is stored on a reservation, recomputed from its parts.
//   slotTotal: sum of the hourly rates frozen on its slots at booking time
export function summarizeMoney({ slotTotal, addOns, payments }) {
  const totalAmount = slotTotal + addOnsTotal(addOns);
  const amountPaid = sumPayments(payments);
  return { totalAmount, amountPaid, paymentStatus: paymentStatusFor(totalAmount, amountPaid) };
}

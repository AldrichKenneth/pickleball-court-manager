// unpaid: nothing received, partial: some received, paid: the total is covered.
export function paymentStatusFor(totalAmount, amountPaid) {
  if (totalAmount <= 0 || amountPaid >= totalAmount) return 'paid';
  if (amountPaid > 0) return 'partial';
  return 'unpaid';
}

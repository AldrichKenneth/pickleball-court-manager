// Small pieces shared by the reservation panel, details page, list and customer history.
import { Badge } from '@/components/ui';

export const STATUS = {
  reserved: { label: 'Reserved', tone: 'slate' },
  completed: { label: 'Completed', tone: 'green' },
  no_show: { label: 'No-show', tone: 'amber' },
  cancelled: { label: 'Cancelled', tone: 'red' },
};
export const PAYMENT = {
  paid: { label: 'Paid', tone: 'green' },
  partial: { label: 'Partial', tone: 'amber' },
  unpaid: { label: 'Unpaid', tone: 'red' },
};

// "Reserved" is the ordinary state, so it gets a quiet outlined pill that stays visible on white and on the page colour.
export const StatusBadge = ({ status }) =>
  status === 'reserved' ? (
    <span className="inline-flex items-center whitespace-nowrap rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-300">Reserved</span>
  ) : (
    <Badge tone={STATUS[status]?.tone}>{STATUS[status]?.label ?? status}</Badge>
  );

// A cancelled booking has no payment status worth showing: the refund line says what matters.
export const PaymentBadge = ({ r }) =>
  r.status === 'cancelled' ? (
    r.refundDue > 0 ? <Badge tone="amber">Refund due</Badge> : <span className="text-slate-400">-</span>
  ) : (
    <Badge tone={PAYMENT[r.paymentStatus]?.tone}>{PAYMENT[r.paymentStatus]?.label ?? r.paymentStatus}</Badge>
  );

// Query keys that show reservation data. Invalidate these after any change.
export const RESERVATION_KEYS = ['schedule', 'availability', 'reservations', 'reservation', 'customer-reservations', 'dashboard-summary', 'revenue', 'utilization', 'unpaid'];

// Side panel with a reservation's details, opened by clicking a booked block on the schedule.
// Taking payments, completing, marking no-show and cancelling are built on Day 3.
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { get } from '@/api/client';
import { Badge, hourLabel, peso } from '@/components/ui';
import { formatDate } from '@/lib/dates';

const payTone = { paid: 'green', partial: 'amber', unpaid: 'red' };
const payLabel = { paid: 'Paid', partial: 'Partial', unpaid: 'Unpaid' };
const statusLabel = { reserved: 'Reserved', completed: 'Completed', no_show: 'No-show', cancelled: 'Cancelled' };

const Row = ({ label, children }) => (
  <div className="flex justify-between gap-4 py-1.5 text-sm">
    <span className="text-slate-500">{label}</span>
    <span className="text-right font-medium">{children}</span>
  </div>
);

export default function ReservationPanel({ id, onClose }) {
  const { data: r, isLoading, error } = useQuery({
    queryKey: ['reservation', id],
    queryFn: () => get(`/reservations/${id}`),
  });

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/25" onMouseDown={onClose}>
      <aside
        onMouseDown={(e) => e.stopPropagation()}
        aria-label="Reservation details"
        className="flex h-full w-full max-w-[400px] flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold">{r?.reservationCode ?? 'Reservation'}</h2>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {isLoading && <p className="text-sm text-slate-500">Loading…</p>}
          {error && <p className="text-sm text-red-600">{error.message}</p>}
          {r && (
            <>
              <div className="mb-4">
                <div className="text-xl font-semibold">{r.customer?.fullName}</div>
                <div className="text-sm text-slate-500">{r.customer?.contactNumber}</div>
              </div>

              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 px-4">
                <Row label="Court">{r.court?.name}</Row>
                <Row label="Date">{formatDate(r.date)}</Row>
                <Row label="Time">
                  {hourLabel(r.startHour)} – {hourLabel(r.endHour)} ({r.hours} {r.hours === 1 ? 'hour' : 'hours'})
                </Row>
                <Row label="Status">{statusLabel[r.status] ?? r.status}</Row>
              </div>

              <h3 className="mb-1 mt-6 text-sm font-semibold">Payment</h3>
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 px-4">
                <Row label="Total">{peso(r.totalAmount)}</Row>
                <Row label="Paid">{peso(r.amountPaid)}</Row>
                <Row label="Balance">{peso(r.totalAmount - r.amountPaid)}</Row>
                <Row label="Status">
                  <Badge tone={payTone[r.paymentStatus]}>{payLabel[r.paymentStatus]}</Badge>
                </Row>
              </div>

              {r.payments?.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-slate-600">
                  {r.payments.map((p) => (
                    <li key={p._id} className="flex justify-between">
                      <span>
                        {peso(p.amount)} · {p.method}
                        {p.referenceNo ? ` · ${p.referenceNo}` : ''}
                      </span>
                      <span className="text-slate-400">{new Date(p.paidAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}</span>
                    </li>
                  ))}
                </ul>
              )}

              {r.notes && (
                <>
                  <h3 className="mb-1 mt-6 text-sm font-semibold">Notes</h3>
                  <p className="text-sm text-slate-600">{r.notes}</p>
                </>
              )}
            </>
          )}
        </div>

        <div className="border-t border-slate-200 px-6 py-4">
          <Link to={`/reservations/${id}`} className="text-sm font-medium text-brand-700 hover:underline">
            Open full details
          </Link>
          <p className="mt-1 text-xs text-slate-400">Adding payments, completing and cancelling arrive on Day 3.</p>
        </div>
      </aside>
    </div>
  );
}

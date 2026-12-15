// One customer: contact info, totals and booking history.
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { get } from '@/api/client';
import { PaymentBadge, StatusBadge } from '@/components/reservationBits';
import { EmptyState, PageHeader, hourLabel, peso } from '@/components/ui';
import { formatDate } from '@/lib/dates';

const Stat = ({ label, value }) => (
  <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
    <div className="text-xs text-slate-500">{label}</div>
    <div className="text-lg font-semibold">{value}</div>
  </div>
);

export default function CustomerDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: customer, error } = useQuery({ queryKey: ['customer', id], queryFn: () => get(`/customers/${id}`) });
  const { data: history, isLoading } = useQuery({ queryKey: ['customer-reservations', id], queryFn: () => get(`/customers/${id}/reservations`) });

  if (error) return <p className="text-sm text-red-600">{error.message}</p>;
  if (!customer) return <p className="text-sm text-slate-500">Loading…</p>;

  const items = history?.items ?? [];
  const counted = items.filter((r) => r.status !== 'cancelled');
  const spent = counted.reduce((sum, r) => sum + r.amountPaid, 0);
  const owing = counted.filter((r) => r.status !== 'cancelled').reduce((sum, r) => sum + Math.max(r.totalAmount - r.amountPaid, 0), 0);

  return (
    <div>
      <Link to="/customers" className="mb-2 inline-block text-sm text-slate-500 hover:underline">
        ← All customers
      </Link>
      <PageHeader title={customer.fullName} />
      <p className="-mt-4 mb-6 text-sm text-slate-500">
        {customer.contactNumber}
        {customer.email ? ` · ${customer.email}` : ''}
        {customer.notes ? ` · ${customer.notes}` : ''}
        {!customer.isActive && ' · Removed'}
      </p>

      <div className="mb-6 grid max-w-2xl grid-cols-3 gap-3">
        <Stat label="Bookings" value={counted.length} />
        <Stat label="Paid so far" value={peso(spent)} />
        <Stat label="Still owing" value={peso(owing)} />
      </div>

      <h2 className="mb-2 text-sm font-semibold">Booking history</h2>
      {isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {!isLoading && items.length === 0 && <EmptyState>No bookings yet.</EmptyState>}
      {items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Court</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Payment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((r) => (
                <tr key={r._id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/reservations/${r._id}`)}>
                  <td className="whitespace-nowrap px-4 py-3 font-medium">{r.reservationCode}</td>
                  <td className="whitespace-nowrap px-4 py-3">{formatDate(r.date)}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {hourLabel(r.startHour)}–{hourLabel(r.endHour)}
                  </td>
                  <td className="px-4 py-3">{r.court?.name}</td>
                  <td className="px-4 py-3 text-right">{peso(r.totalAmount)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-4 py-3">
                    <PaymentBadge r={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

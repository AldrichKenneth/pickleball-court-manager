// One customer: contact info, totals and booking history.
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { get } from '@/api/client';
import { PaymentBadge, StatusBadge } from '@/components/reservationBits';
import { DataTable, EmptyState, ErrorState, Loading, PageHeader, hourLabel, peso } from '@/components/ui';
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

  if (error) return <ErrorState error={error} />;
  if (!customer) return <Loading />;

  const items = history?.items ?? [];
  const counted = items.filter((r) => r.status !== 'cancelled');
  const spent = counted.reduce((sum, r) => sum + r.amountPaid, 0);
  const owing = counted.filter((r) => r.status !== 'cancelled').reduce((sum, r) => sum + Math.max(r.totalAmount - r.amountPaid, 0), 0);

  return (
    <div>
      <Link to="/customers" className="mb-1 inline-block py-3 text-sm text-slate-500 hover:underline">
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
      {isLoading && <Loading />}
      {!isLoading && items.length === 0 && <EmptyState>No bookings yet.</EmptyState>}
      {items.length > 0 && (
        <DataTable
          testId="history-table"
          rows={items}
          onRowClick={(r) => navigate(`/reservations/${r._id}`)}
          columns={[
            { key: 'code', header: 'Code', nowrap: true, cell: (r) => <span className="font-medium">{r.reservationCode}</span> },
            { key: 'date', header: 'Date', nowrap: true, card: 'title', cell: (r) => formatDate(r.date) },
            { key: 'time', header: 'Time', nowrap: true, cell: (r) => `${hourLabel(r.startHour)}–${hourLabel(r.endHour)}` },
            { key: 'court', header: 'Court', cell: (r) => r.court?.name },
            { key: 'total', header: 'Total', align: 'right', cell: (r) => peso(r.totalAmount) },
            { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
            { key: 'payment', header: 'Payment', card: 'title', cell: (r) => <PaymentBadge r={r} /> },
          ]}
        />
      )}
    </div>
  );
}

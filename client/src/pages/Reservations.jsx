// All reservations with filters and pagination. Click a row for the full details.
import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { get } from '@/api/client';
import { PaymentBadge, StatusBadge } from '@/components/reservationBits';
import ExportButton from '@/components/ExportButton';
import { Button, DataTable, EmptyState, ErrorState, Loading, PageHeader, Pagination, hourLabel, inputClass, peso } from '@/components/ui';
import { formatDate } from '@/lib/dates';

const LIMIT = 15;
const blank = { search: '', from: '', to: '', court: '', status: '', paymentStatus: '' };

export default function Reservations() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState(blank);
  const [search, setSearch] = useState(''); // debounced copy of filters.search
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(filters.search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [filters.search]);

  const set = (key) => (e) => {
    setFilters((f) => ({ ...f, [key]: e.target.value }));
    if (key !== 'search') setPage(1);
  };

  const { data: courts } = useQuery({ queryKey: ['courts'], queryFn: () => get('/courts') });
  const { data, isLoading, error } = useQuery({
    queryKey: ['reservations', { ...filters, search, page }],
    queryFn: () =>
      get('/reservations', { search, from: filters.from, to: filters.to, court: filters.court, status: filters.status, paymentStatus: filters.paymentStatus, page, limit: LIMIT }),
    placeholderData: keepPreviousData,
  });

  const items = data?.items ?? [];
  const filtered = JSON.stringify(filters) !== JSON.stringify(blank);

  return (
    <div>
      <PageHeader
        title="Reservations"
        action={
          <ExportButton
            path="/reservations/export"
            label={filtered ? 'Export filtered CSV' : 'Export CSV'}
            query={{ search, from: filters.from, to: filters.to, court: filters.court, status: filters.status, paymentStatus: filters.paymentStatus }}
          />
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
        <label className="col-span-2 block sm:col-auto">
          <span className="mb-1 block text-xs font-medium text-slate-500">Search</span>
          <input className={`${inputClass} sm:w-56`} placeholder="Name or code" aria-label="Search reservations" value={filters.search} onChange={set('search')} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">From</span>
          <input type="date" className={inputClass} aria-label="From date" value={filters.from} onChange={set('from')} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">To</span>
          <input type="date" className={inputClass} aria-label="To date" value={filters.to} onChange={set('to')} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Court</span>
          <select className={inputClass} aria-label="Court" value={filters.court} onChange={set('court')}>
            <option value="">All courts</option>
            {(courts?.items ?? []).map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Status</span>
          <select className={inputClass} aria-label="Status" value={filters.status} onChange={set('status')}>
            <option value="">Any status</option>
            <option value="reserved">Reserved</option>
            <option value="completed">Completed</option>
            <option value="no_show">No-show</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Payment</span>
          <select className={inputClass} aria-label="Payment status" value={filters.paymentStatus} onChange={set('paymentStatus')}>
            <option value="">Any payment</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partial</option>
            <option value="paid">Paid</option>
          </select>
        </label>
        {filtered && (
          <Button
            variant="ghost"
            className="self-end"
            onClick={() => {
              setFilters(blank);
              setSearch('');
              setPage(1);
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {!isLoading && !error && items.length === 0 && (
        <EmptyState>{filtered ? 'No reservations match these filters.' : 'No reservations yet. Book a court from the Schedule page.'}</EmptyState>
      )}

      {items.length > 0 && (
        <DataTable
          testId="reservations-table"
          rows={items}
          onRowClick={(r) => navigate(`/reservations/${r._id}`)}
          columns={[
            { key: 'code', header: 'Code', nowrap: true, cell: (r) => <span className="font-medium">{r.reservationCode}</span> },
            { key: 'customer', header: 'Customer', card: 'title', cell: (r) => r.customer?.fullName },
            { key: 'date', header: 'Date', nowrap: true, cell: (r) => formatDate(r.date) },
            { key: 'time', header: 'Time', nowrap: true, cell: (r) => `${hourLabel(r.startHour)}–${hourLabel(r.endHour)}` },
            { key: 'court', header: 'Court', cell: (r) => r.court?.name },
            { key: 'total', header: 'Total', align: 'right', cell: (r) => peso(r.totalAmount) },
            { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
            { key: 'payment', header: 'Payment', card: 'title', cell: (r) => <PaymentBadge r={r} /> },
          ]}
        />
      )}
      <Pagination page={page} limit={LIMIT} total={data?.total ?? 0} onChange={setPage} />
    </div>
  );
}

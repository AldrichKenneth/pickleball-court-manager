// All reservations with filters and pagination. Click a row for the full details.
import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { get } from '@/api/client';
import { PaymentBadge, StatusBadge } from '@/components/reservationBits';
import { Button, EmptyState, PageHeader, Pagination, hourLabel, inputClass, peso } from '@/components/ui';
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
      <PageHeader title="Reservations" />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Search</span>
          <input className={`${inputClass} w-56`} placeholder="Name or code" aria-label="Search reservations" value={filters.search} onChange={set('search')} />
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

      {isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {error && <p className="text-sm text-red-600">{error.message}</p>}
      {!isLoading && !error && items.length === 0 && (
        <EmptyState>{filtered ? 'No reservations match these filters.' : 'No reservations yet. Book a court from the Schedule page.'}</EmptyState>
      )}

      {items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Customer</th>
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
                  <td className="px-4 py-3">{r.customer?.fullName}</td>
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
      <Pagination page={page} limit={LIMIT} total={data?.total ?? 0} onChange={setPage} />
    </div>
  );
}

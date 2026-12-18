// All reservations with filters and pagination. Click a row for the full details.
import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { get } from '@/api/client';
import { PaymentBadge, StatusBadge } from '@/components/reservationBits';
import ExportButton from '@/components/ExportButton';
import DeletedRecords from '@/components/DeletedRecords';
import { useAuth } from '@/context/AuthContext';
import { Button, DataTable, EmptyState, ErrorState, Loading, PageHeader, Pagination, hourLabel, inputClass, peso, useMediaQuery } from '@/components/ui';
import { formatDate } from '@/lib/dates';

const LIMIT = 15;
const shortDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

// Phones: one compact card per booking (who and payment, when and where, then code, total and status).
function PhoneList({ rows, onOpen }) {
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card" data-testid="reservations-table">
      {rows.map((r) => (
        <li key={r._id}>
          <button type="button" onClick={() => onOpen(r)} className="block w-full px-4 py-3.5 text-left active:bg-slate-50">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-base font-bold">{r.customer?.fullName}</span>
              <PaymentBadge r={r} />
            </div>
            <div className="mt-0.5 text-sm text-slate-700">
              {shortDay(r.date)} · {hourLabel(r.startHour)}–{hourLabel(r.endHour)} · {r.court?.name}
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-slate-600">
              <span className="num">{r.reservationCode}</span>
              <span className="flex items-center gap-2">
                <StatusBadge status={r.status} />
                <span className="num text-sm font-bold text-navy-900">{peso(r.totalAmount)}</span>
              </span>
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
const blank = { search: '', from: '', to: '', court: '', status: '', paymentStatus: '' };

export default function Reservations() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const isAdmin = user?.role === 'admin';
  const tab = isAdmin && params.get('tab') === 'deleted' ? 'deleted' : 'all';
  const wide = useMediaQuery('(min-width: 768px)');
  const [filters, setFilters] = useState(blank);
  const [search, setSearch] = useState(''); // debounced copy of filters.search
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false); // phones only; md and up always show them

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
    enabled: tab === 'all',
  });

  const items = data?.items ?? [];
  const filtered = JSON.stringify(filters) !== JSON.stringify(blank);
  const activeCount = Object.values(filters).filter(Boolean).length;

  return (
    <div>
      <PageHeader
        title="Reservations"
        action={
          tab === 'all' && (
            <ExportButton
              path="/reservations/export"
              label={filtered ? 'Export filtered CSV' : 'Export CSV'}
              query={{ search, from: filters.from, to: filters.to, court: filters.court, status: filters.status, paymentStatus: filters.paymentStatus }}
            />
          )
        }
      />

      {/* Admins get a second tab with the reservations that were deleted for good. Staff see no tabs at all. */}
      {isAdmin && (
        <div role="tablist" aria-label="Reservations" className="-mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 md:mx-0 md:px-0">
          {[
            ['all', 'All reservations'],
            ['deleted', 'Deleted records'],
          ].map(([key, label]) => (
            <button
              key={key}
              role="tab"
              type="button"
              id={`res-tab-${key}`}
              aria-selected={tab === key}
              aria-controls="res-panel"
              tabIndex={tab === key ? 0 : -1}
              onClick={() => setParams(key === 'all' ? {} : { tab: key }, { replace: true })}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const next = key === 'all' ? 'deleted' : 'all';
                  setParams(next === 'all' ? {} : { tab: next }, { replace: true });
                  requestAnimationFrame(() => document.getElementById(`res-tab-${next}`)?.focus());
                }
              }}
              className={`-mb-px inline-flex min-h-12 shrink-0 items-center whitespace-nowrap border-b-[3px] px-4 text-sm font-semibold transition-colors ${
                tab === key ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-600 hover:text-navy-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div role={isAdmin ? 'tabpanel' : undefined} id="res-panel" aria-labelledby={isAdmin ? `res-tab-${tab}` : undefined}>
      {tab === 'deleted' && <DeletedRecords />}
      {tab === 'all' && (
        <>
      {/* Search is always in reach. On a phone the other filters sit behind one button that says how many are on. */}
      <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-card md:p-4">
        <div className="flex items-end gap-2">
          <label className="block min-w-0 flex-1 md:max-w-sm">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Search</span>
            <input className={inputClass} placeholder="Name or code" aria-label="Search reservations" value={filters.search} onChange={set('search')} />
          </label>
          <Button
            variant="secondary"
            className="shrink-0 md:hidden"
            aria-expanded={showFilters}
            aria-controls="reservation-filters"
            onClick={() => setShowFilters((o) => !o)}
          >
            Filters{activeCount > 0 ? ` (${activeCount})` : ''}
          </Button>
        </div>
        <div id="reservation-filters" className={`${showFilters ? 'grid' : 'hidden'} mt-3 grid-cols-2 gap-3 md:mt-3 md:grid md:grid-cols-3 xl:grid-cols-6`}>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">From</span>
            <input type="date" className={inputClass} aria-label="From date" value={filters.from} onChange={set('from')} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">To</span>
            <input type="date" className={inputClass} aria-label="To date" value={filters.to} onChange={set('to')} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Court</span>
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
            <span className="mb-1 block text-xs font-semibold text-slate-600">Status</span>
            <select className={inputClass} aria-label="Status" value={filters.status} onChange={set('status')}>
              <option value="">Any status</option>
              <option value="reserved">Reserved</option>
              <option value="completed">Completed</option>
              <option value="no_show">No-show</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Payment</span>
            <select className={inputClass} aria-label="Payment status" value={filters.paymentStatus} onChange={set('paymentStatus')}>
              <option value="">Any payment</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
            </select>
          </label>
          {filtered && (
            <div className="col-span-2 flex items-end md:col-span-1">
              <Button
                variant="ghost"
                className="w-full md:w-auto"
                onClick={() => {
                  setFilters(blank);
                  setSearch('');
                  setPage(1);
                }}
              >
                Clear filters
              </Button>
            </div>
          )}
        </div>
      </div>

      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {!isLoading && !error && items.length === 0 && (
        <EmptyState
          action={
            filtered ? undefined : (
              <Link to="/schedule?book=1" className="inline-flex min-h-10 items-center rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white hover:bg-brand-700 pointer-coarse:min-h-11">
                New reservation
              </Link>
            )
          }
        >
          {filtered ? 'No reservations match these filters.' : 'No reservations yet. Book a court from the Schedule page.'}
        </EmptyState>
      )}

      {items.length > 0 && !wide && <PhoneList rows={items} onOpen={(r) => navigate(`/reservations/${r._id}`)} />}
      {items.length > 0 && wide && (
        <DataTable
          testId="reservations-table"
          rows={items}
          rowHref={(r) => `/reservations/${r._id}`}
          columns={[
            { key: 'code', header: 'Code', nowrap: true, cls: 'hidden lg:table-cell', cell: (r) => <span className="num font-semibold">{r.reservationCode}</span> },
            { key: 'customer', header: 'Customer', link: true, card: 'title', cell: (r) => (
              <>
                <span className="font-semibold">{r.customer?.fullName}</span>
                <span className="num block text-xs text-slate-500 lg:hidden">{r.reservationCode}</span>
              </>
            ) },
            { key: 'date', header: 'Date', nowrap: true, cell: (r) => (
              <>
                {formatDate(r.date)}
                <span className="block text-xs text-slate-500 lg:hidden">{hourLabel(r.startHour)}–{hourLabel(r.endHour)}</span>
              </>
            ) },
            { key: 'time', header: 'Time', nowrap: true, cls: 'hidden lg:table-cell', cell: (r) => `${hourLabel(r.startHour)}–${hourLabel(r.endHour)}` },
            { key: 'court', header: 'Court', nowrap: true, cell: (r) => r.court?.name },
            { key: 'status', header: 'Status', nowrap: true, cell: (r) => <StatusBadge status={r.status} /> },
            { key: 'payment', header: 'Payment', nowrap: true, card: 'title', cell: (r) => <PaymentBadge r={r} /> },
            { key: 'total', header: 'Total', align: 'right', strong: true, cell: (r) => peso(r.totalAmount) },
          ]}
        />
      )}
      <Pagination page={page} limit={LIMIT} total={data?.total ?? 0} onChange={setPage} />
        </>
      )}
      </div>
    </div>
  );
}

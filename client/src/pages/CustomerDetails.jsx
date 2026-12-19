// One customer: contact info, totals and booking history.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { get } from '@/api/client';
import { PaymentBadge, StatusBadge } from '@/components/reservationBits';
import { Badge, DataTable, EmptyState, ErrorState, Loading, PageHeader, Pagination, hourLabel, peso } from '@/components/ui';
import { formatDate } from '@/lib/dates';

const Stat = ({ label, value, warn }) => (
  <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-card">
    <div className="text-xs font-medium text-slate-500">{label}</div>
    <div className={`num mt-0.5 text-lg font-bold md:text-xl ${warn ? 'text-[#8a1f19]' : ''}`}>{value}</div>
  </div>
);
const LIMIT = 20; // bookings per page
const looksLikePhone = (s) => /^[+\d][\d\s()-]{5,}$/.test(s ?? '');

export default function CustomerDetails() {
  const { id } = useParams();
  const { data: customer, error } = useQuery({ queryKey: ['customer', id], queryFn: () => get(`/customers/${id}`) });
  // The page belongs to one customer: opening another customer starts at their first page.
  const [pageState, setPageState] = useState({ id, page: 1 });
  const page = pageState.id === id ? pageState.page : 1;
  const setPage = (p) => setPageState({ id, page: p });
  // 'customer-reservations' stays the first part of the key so a booking made or changed anywhere reloads this list.
  const { data: history, isLoading } = useQuery({
    queryKey: ['customer-reservations', id, { page }],
    queryFn: () => get(`/customers/${id}/reservations`, { page, limit: LIMIT }),
    // Turning a page keeps the old rows on screen until the new ones arrive, but never another customer's rows.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === id ? previous : undefined),
  });

  if (error) return <ErrorState error={error} />;
  if (!customer) return <Loading />;

  const items = history?.items ?? [];
  // The three numbers cover every booking this customer has, not just the page on screen (the server adds them up).
  const totals = history?.totals;

  return (
    <div>
      <Link to="/customers" className="-ml-1 mb-1 inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-sm font-semibold text-brand-700 hover:underline">
        <span aria-hidden="true">←</span> All customers
      </Link>
      <PageHeader title={customer.fullName} />

      <section aria-label="Contact details" className="mb-4 max-w-3xl rounded-2xl border border-slate-200 bg-white p-4 shadow-card md:p-5">
        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-slate-500">Contact number</dt>
            <dd className="num mt-0.5 font-semibold">
              {looksLikePhone(customer.contactNumber) ? (
                <a href={`tel:${customer.contactNumber.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-11 items-center text-brand-700 hover:underline md:min-h-0">
                  {customer.contactNumber}
                </a>
              ) : (
                customer.contactNumber
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Email</dt>
            <dd className="mt-0.5 break-all font-semibold">{customer.email || <span className="font-normal text-slate-500">None</span>}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium text-slate-500">Notes</dt>
            <dd className="mt-0.5">{customer.notes || <span className="text-slate-500">None</span>}</dd>
          </div>
        </dl>
        {!customer.isActive && (
          <p className="mt-3 text-sm">
            <Badge tone="slate">Removed</Badge> <span className="text-slate-600">This customer was removed. Their bookings are kept.</span>
          </p>
        )}
      </section>

      <div className="mb-6 grid max-w-3xl grid-cols-3 gap-2 sm:gap-3">
        <Stat label="Bookings" value={totals ? totals.bookings : '…'} />
        <Stat label="Paid so far" value={totals ? peso(totals.paid) : '…'} />
        <Stat label="Still owing" value={totals ? peso(totals.owing) : '…'} warn={(totals?.owing ?? 0) > 0} />
      </div>

      <h2 className="mb-3 text-lg font-bold">Booking history</h2>
      {isLoading && <Loading />}
      {!isLoading && (history?.total ?? 0) === 0 && (
        <EmptyState
          action={
            <Link to="/schedule?book=1" className="inline-flex min-h-10 items-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 pointer-coarse:min-h-11">
              New reservation
            </Link>
          }
        >
          No bookings yet.
        </EmptyState>
      )}
      {items.length > 0 && (
        <DataTable
          testId="history-table"
          rows={items}
          rowHref={(r) => `/reservations/${r._id}`}
          columns={[
            { key: 'code', header: 'Code', nowrap: true, lgOnly: true, cell: (r) => <span className="num font-semibold">{r.reservationCode}</span> },
            {
              key: 'date',
              header: 'Date',
              nowrap: true,
              card: 'title',
              cell: (r) => (
                <>
                  {formatDate(r.date)}
                  <span className="num hidden text-xs text-slate-500 md:max-lg:block">
                    {hourLabel(r.startHour)}–{hourLabel(r.endHour)} · {r.reservationCode}
                  </span>
                </>
              ),
            },
            { key: 'time', header: 'Time', nowrap: true, lgOnly: true, cell: (r) => `${hourLabel(r.startHour)}–${hourLabel(r.endHour)}` },
            { key: 'court', header: 'Court', nowrap: true, cell: (r) => r.court?.name },
            { key: 'status', header: 'Status', width: '8.5rem', cell: (r) => <StatusBadge status={r.status} /> },
            { key: 'payment', header: 'Payment', width: '8rem', card: 'title', cell: (r) => <PaymentBadge r={r} /> },
            { key: 'total', header: 'Total', align: 'right', strong: true, cell: (r) => peso(r.totalAmount) },
          ]}
        />
      )}
      <Pagination page={page} limit={LIMIT} total={history?.total ?? 0} onChange={setPage} />
    </div>
  );
}

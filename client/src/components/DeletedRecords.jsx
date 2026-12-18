// Admin only: a quiet list of reservations that were deleted for good (who, when, why, how much was on them).
// Shown on the Reservations screen's "Deleted records" tab; staff never see the tab and the server refuses them anyway.
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { DataTable, EmptyState, ErrorState, Loading, Pagination, hourLabel, peso } from '@/components/ui';
import { formatDate } from '@/lib/dates';

const LIMIT = 10;
const when = (iso) => new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });

export default function DeletedRecords() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const { data, error, isLoading } = useQuery({
    queryKey: ['deletions', page],
    queryFn: () => get('/reservations/deletions', { page, limit: LIMIT }),
    enabled: user?.role === 'admin',
    placeholderData: keepPreviousData,
  });
  if (user?.role !== 'admin') return null;
  const items = data?.items ?? [];

  return (
    <section aria-label="Deleted records" data-testid="deleted-records">
      <p className="mb-4 max-w-2xl text-sm text-slate-600">
        Reservations that were deleted for good, with who removed them, when and why. The money on them is no longer in any report.
      </p>
      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {!isLoading && !error && items.length === 0 && <EmptyState>Nothing has been deleted.</EmptyState>}
      {items.length > 0 && (
        <DataTable
          testId="deleted-list"
          rows={items}
          columns={[
            { key: 'code', header: 'Code', nowrap: true, lgOnly: true, card: 'hide', cell: (d) => <span className="num font-semibold">{d.reservationCode}</span> },
            {
              key: 'customer',
              header: 'Customer',
              card: 'title',
              cell: (d) => (
                <>
                  <span className="font-semibold">{d.customerName || '–'}</span>
                  <span className="num block whitespace-nowrap text-xs text-slate-500 lg:hidden">{d.reservationCode}</span>
                </>
              ),
            },
            {
              key: 'booking',
              header: 'Booking',
              cell: (d) => (
                <>
                  <span className="whitespace-nowrap">{formatDate(d.date)}</span>
                  <span className="num block whitespace-nowrap text-xs text-slate-500">
                    {hourLabel(d.startHour)}–{hourLabel(d.endHour)} · {d.courtName}
                  </span>
                </>
              ),
            },
            {
              key: 'deleted',
              header: 'Deleted',
              lgOnly: true,
              cell: (d) => (
                <>
                  <span className="font-medium">{d.deletedByName || '–'}</span>
                  <span className="block whitespace-nowrap text-xs text-slate-500">{when(d.deletedAt)}</span>
                </>
              ),
            },
            {
              key: 'reason',
              header: 'Reason',
              wide: true,
              cell: (d) => (
                <>
                  <span className="block break-words text-slate-600">{d.reason || '–'}</span>
                  <span className="hidden text-xs text-slate-500 md:max-lg:block">
                    Deleted by {d.deletedByName || '–'}, {when(d.deletedAt)}
                  </span>
                </>
              ),
            },
            { key: 'total', header: 'Total', align: 'right', lgOnly: true, cell: (d) => peso(d.totalAmount) },
            { key: 'paid', header: 'Collected', align: 'right', strong: true, card: 'title', cell: (d) => peso(d.amountPaid) },
          ]}
        />
      )}
      <Pagination page={page} limit={LIMIT} total={data?.total ?? 0} onChange={setPage} />
    </section>
  );
}

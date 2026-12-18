// Admin only: a quiet list of reservations that were deleted for good (who, when, why, how much was on them).
// Shown on the Reservations screen's "Deleted records" tab; staff never see the tab and the server refuses them anyway.
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { EmptyState, ErrorState, Loading, Pagination, hourLabel, peso } from '@/components/ui';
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
      <p className="mb-3 max-w-2xl text-sm text-slate-600">
        Reservations that were deleted for good, with who removed them, when and why. The money on them is no longer in any report.
      </p>
      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}
      {!isLoading && !error && items.length === 0 && <EmptyState>Nothing has been deleted.</EmptyState>}
      {items.length > 0 && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card" data-testid="deleted-list">
          {items.map((d) => (
            <li key={d._id} className="px-4 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="min-w-0 font-semibold">
                  <span className="num">{d.reservationCode}</span> · {d.customerName}
                </span>
                <span className="num font-bold">{peso(d.amountPaid)} collected</span>
              </div>
              <div className="text-slate-600">
                {formatDate(d.date)} · {hourLabel(d.startHour)}–{hourLabel(d.endHour)} · {d.courtName}
              </div>
              <div className="mt-0.5 text-xs text-slate-600">
                Deleted by {d.deletedByName} on {when(d.deletedAt)}
                {d.reason ? ` · “${d.reason}”` : ''}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} limit={LIMIT} total={data?.total ?? 0} onChange={setPage} />
    </section>
  );
}

// Dashboard: today at a glance. Everything here comes from /dashboard/summary plus two small report calls.
import { Link, useNavigate } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { ChartTable, RevenueChart, UtilizationRows } from '@/components/charts';
import { PaymentBadge, StatusBadge } from '@/components/reservationBits';
import { Badge, Button, DataTable, EmptyState, ErrorState, Loading, PageHeader, hourLabel, peso } from '@/components/ui';
import { addDays, formatDate, formatDay, manilaToday } from '@/lib/dates';

function Stat({ label, value, note, tone = 'default', testId }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 sm:p-5" data-testid={testId}>
      <div className="text-xs text-slate-500 sm:text-sm">{label}</div>
      <div className={`mt-1 truncate text-2xl font-semibold sm:text-3xl ${tone === 'danger' ? 'text-red-600' : 'text-slate-900'}`}>{value}</div>
      <div className="mt-1 text-xs text-slate-500 sm:text-sm">{note}</div>
    </div>
  );
}

function Card({ title, action, children, testId }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5" data-testid={testId}>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const monthRange = (monthFrom, date) => {
  const fmt = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  return monthFrom === date ? fmt(date) : `${fmt(monthFrom)} to ${new Date(`${date}T00:00:00Z`).getUTCDate()}`;
};

export default function Dashboard() {
  const navigate = useNavigate();
  const today = manilaToday();
  const weekFrom = addDays(today, -6);

  const summary = useQuery({
    queryKey: ['dashboard-summary', today],
    queryFn: () => get('/dashboard/summary', { date: today }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const week = useQuery({
    queryKey: ['revenue', weekFrom, today, 'day'],
    queryFn: () => get('/reports/revenue', { from: weekFrom, to: today, groupBy: 'day' }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const util = useQuery({
    queryKey: ['utilization', today, today],
    queryFn: () => get('/reports/utilization', { from: today, to: today }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  const s = summary.data;
  const bars = (week.data?.series ?? []).map((b) => ({ ...b, label: formatDay(b.key), fullLabel: formatDate(b.key) }));

  return (
    <div>
      <PageHeader
        title="Dashboard"
        action={<Button onClick={() => navigate('/schedule?book=1')}>+ New reservation</Button>}
      />
      <p className="-mt-4 mb-6 text-sm text-slate-500">{formatDate(today)}</p>

      {summary.error && (
        <div className="mb-4">
          <ErrorState error={summary.error} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat
          testId="stat-reservations"
          label="Reservations today"
          value={s ? s.reservationsToday.count : '…'}
          note={s ? `${s.reservationsToday.hours} court-${s.reservationsToday.hours === 1 ? 'hour' : 'hours'} booked` : ' '}
        />
        <Stat
          testId="stat-collected"
          label="Collected today"
          value={s ? peso(s.collectedToday) : '…'}
          note={s ? `of ${peso(s.reservationsToday.bookedAmount)} booked today` : ' '}
        />
        <Stat
          testId="stat-month"
          label="This month"
          value={s ? peso(s.collectedMonth) : '…'}
          note={s ? monthRange(s.monthFrom, s.date) : ' '}
        />
        <Stat
          testId="stat-unpaid"
          tone={s && s.unpaid.balance > 0 ? 'danger' : 'default'}
          label="Unpaid balance"
          value={s ? peso(s.unpaid.balance) : '…'}
          note={s ? `across ${s.unpaid.count} ${s.unpaid.count === 1 ? 'reservation' : 'reservations'}` : ' '}
        />
      </div>

      <div className="mt-6">
        <Card
          testId="today-table"
          title="Today's reservations"
          action={
            <Link to="/reservations" className="inline-block py-2 text-sm font-medium text-brand-700 hover:underline">
              View all reservations →
            </Link>
          }
        >
          {s && s.reservations.length === 0 && (
            <EmptyState>
              No reservations today yet.{' '}
              <Link to="/schedule" className="font-medium text-brand-700 hover:underline">
                Open the schedule
              </Link>{' '}
              to book a court.
            </EmptyState>
          )}
          {s && s.reservations.length > 0 && (
            <div className="-mx-2">
              <DataTable
                bordered={false}
                pad="px-2 py-2.5"
                testId="today-rows"
                rows={s.reservations}
                onRowClick={(r) => navigate(`/reservations/${r._id}`)}
                columns={[
                  { key: 'time', header: 'Time', nowrap: true, card: 'title', cell: (r) => <span className="font-medium">{hourLabel(r.startHour)}–{hourLabel(r.endHour)}</span> },
                  { key: 'court', header: 'Court', cell: (r) => r.court?.name },
                  { key: 'customer', header: 'Customer', cell: (r) => r.customer?.fullName },
                  { key: 'hours', header: 'Hours', align: 'right', card: 'hide', cell: (r) => r.hours },
                  { key: 'amount', header: 'Amount', align: 'right', cell: (r) => peso(r.totalAmount) },
                  { key: 'payment', header: 'Payment', card: 'title', cell: (r) => <PaymentBadge r={r} /> },
                  { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
                ]}
              />
            </div>
          )}
          {!s && !summary.error && <Loading />}
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card
          testId="week-chart"
          title="Revenue, last 7 days"
          action={week.data && <span className="text-sm font-semibold">{peso(week.data.total)}</span>}
        >
          {week.error && <ErrorState error={week.error} />}
          {week.data && (
            <>
              <RevenueChart rows={bars} highlightLast height={200} ariaLabel={`Money collected per day for the last 7 days, ${peso(week.data.total)} in total`} />
              <ChartTable
                caption="Money collected per day, last 7 days"
                rows={bars}
                columns={[
                  { key: 'fullLabel', label: 'Day' },
                  { key: 'count', label: 'Payments', right: true },
                  { key: 'total', label: 'Collected', right: true, render: (r) => peso(r.total) },
                ]}
              />
            </>
          )}
          {!week.data && !week.error && <Loading />}
        </Card>

        <Card testId="util-card" title="Court utilization today">
          {util.error && <ErrorState error={util.error} />}
          {util.data && (
            <>
              <UtilizationRows courts={util.data.courts} />
              <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                Open hours: {hourLabel(util.data.openHour)} to {hourLabel(util.data.closeHour)} (from Settings)
              </p>
            </>
          )}
          {!util.data && !util.error && <Loading />}
        </Card>

        <Card
          testId="needs-payment"
          title="Needs payment"
          action={
            <Link to="/reports?tab=unpaid" className="inline-block py-3 text-sm font-medium text-brand-700 hover:underline">
              View all unpaid →
            </Link>
          }
        >
          {s && s.needsPayment.length === 0 && <p className="text-sm text-slate-500">Nothing outstanding. Every reservation is paid up.</p>}
          {s && s.needsPayment.length > 0 && (
            <ul className="divide-y divide-slate-100">
              {s.needsPayment.map((r) => (
                <li key={r._id}>
                  <Link to={`/reservations/${r._id}`} className="flex items-center justify-between gap-3 py-2.5 hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-900">{r.customer?.fullName}</span>
                      <span className="block text-xs text-slate-500">
                        {r.date === today ? 'Today' : formatDate(r.date)}, {hourLabel(r.startHour)} · {r.court?.name}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-semibold text-red-600">{peso(r.balance)}</span>
                      {r.overdue && <Badge tone="red">Overdue</Badge>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {!s && !summary.error && <Loading />}
        </Card>
      </div>
    </div>
  );
}

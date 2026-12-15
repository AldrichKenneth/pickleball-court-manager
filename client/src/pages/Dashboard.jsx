// Dashboard: today at a glance. Everything here comes from /dashboard/summary plus two small report calls.
import { Link, useNavigate } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { ChartTable, RevenueChart, UtilizationRows } from '@/components/charts';
import { PaymentBadge, StatusBadge } from '@/components/reservationBits';
import { Badge, Button, EmptyState, PageHeader, hourLabel, peso } from '@/components/ui';
import { addDays, formatDate, formatDay, manilaToday } from '@/lib/dates';

function Stat({ label, value, note, tone = 'default', testId }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5" data-testid={testId}>
      <div className="text-sm text-slate-500">{label}</div>
      <div className={`mt-1 text-3xl font-semibold ${tone === 'danger' ? 'text-red-600' : 'text-slate-900'}`}>{value}</div>
      <div className="mt-1 text-sm text-slate-500">{note}</div>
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

      {summary.error && <p className="mb-4 text-sm text-red-600">{summary.error.message}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
            <Link to="/reservations" className="text-sm font-medium text-brand-700 hover:underline">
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
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-2 py-2">Time</th>
                    <th className="px-2 py-2">Court</th>
                    <th className="px-2 py-2">Customer</th>
                    <th className="px-2 py-2 text-right">Hours</th>
                    <th className="px-2 py-2 text-right">Amount</th>
                    <th className="px-2 py-2">Payment</th>
                    <th className="px-2 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {s.reservations.map((r) => (
                    <tr key={r._id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/reservations/${r._id}`)}>
                      <td className="whitespace-nowrap px-2 py-2.5 font-medium">
                        {hourLabel(r.startHour)}–{hourLabel(r.endHour)}
                      </td>
                      <td className="px-2 py-2.5">{r.court?.name}</td>
                      <td className="px-2 py-2.5">{r.customer?.fullName}</td>
                      <td className="px-2 py-2.5 text-right">{r.hours}</td>
                      <td className="px-2 py-2.5 text-right">{peso(r.totalAmount)}</td>
                      <td className="px-2 py-2.5">
                        <PaymentBadge r={r} />
                      </td>
                      <td className="px-2 py-2.5">
                        <StatusBadge status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!s && !summary.error && <p className="text-sm text-slate-500">Loading…</p>}
        </Card>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card
          testId="week-chart"
          title="Revenue, last 7 days"
          action={week.data && <span className="text-sm font-semibold">{peso(week.data.total)}</span>}
        >
          {week.error && <p className="text-sm text-red-600">{week.error.message}</p>}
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
          {!week.data && !week.error && <p className="text-sm text-slate-500">Loading…</p>}
        </Card>

        <Card testId="util-card" title="Court utilization today">
          {util.error && <p className="text-sm text-red-600">{util.error.message}</p>}
          {util.data && (
            <>
              <UtilizationRows courts={util.data.courts} />
              <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                Open hours: {hourLabel(util.data.openHour)} to {hourLabel(util.data.closeHour)} (from Settings)
              </p>
            </>
          )}
          {!util.data && !util.error && <p className="text-sm text-slate-500">Loading…</p>}
        </Card>

        <Card
          testId="needs-payment"
          title="Needs payment"
          action={
            <Link to="/reports?tab=unpaid" className="text-sm font-medium text-brand-700 hover:underline">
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
          {!s && !summary.error && <p className="text-sm text-slate-500">Loading…</p>}
        </Card>
      </div>
    </div>
  );
}

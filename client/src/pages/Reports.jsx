// Reports: Revenue (money collected), Utilization (hours booked), Unpaid and Refunds due. Pick a tab with ?tab=.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { ChartTable, RevenueChart, UtilizationRows } from '@/components/charts';
import ExportButton from '@/components/ExportButton';
import { Badge, DataTable, EmptyState, ErrorState, Loading, PageHeader, hourLabel, inputClass, peso } from '@/components/ui';
import { addDays, firstOfMonth, formatDate, formatDay, formatMonth, formatShort, manilaToday } from '@/lib/dates';

const TABS = [
  { key: 'revenue', label: 'Revenue' },
  { key: 'utilization', label: 'Utilization' },
  { key: 'unpaid', label: 'Unpaid' },
  { key: 'refunds', label: 'Refunds due' },
];

function presets(today) {
  const lastMonthEnd = addDays(firstOfMonth(today), -1);
  return [
    { key: '7d', label: 'Last 7 days', from: addDays(today, -6), to: today, groupBy: 'day' },
    { key: '30d', label: 'Last 30 days', from: addDays(today, -29), to: today, groupBy: 'day' },
    { key: 'month', label: 'This month', from: firstOfMonth(today), to: today, groupBy: 'day' },
    { key: 'lastmonth', label: 'Last month', from: firstOfMonth(lastMonthEnd), to: lastMonthEnd, groupBy: 'day' },
    { key: 'year', label: 'This year', from: `${today.slice(0, 4)}-01-01`, to: today, groupBy: 'month' },
  ];
}

function Card({ label, value, note, testId }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4" data-testid={testId}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-0.5 text-2xl font-semibold text-slate-900">{value}</div>
      {note && <div className="mt-0.5 text-xs text-slate-500">{note}</div>}
    </div>
  );
}

function Filters({ range, setRange, showGroup }) {
  const today = manilaToday();
  const list = presets(today);
  const active = list.find((p) => p.from === range.from && p.to === range.to)?.key;
  return (
    <div className="mb-5 flex flex-wrap items-end gap-3" data-testid="report-filters">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Date range presets">
        {list.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setRange((r) => ({ ...r, from: p.from, to: p.to, groupBy: p.groupBy }))}
            aria-pressed={active === p.key}
            className={`rounded-full border px-3 py-1.5 text-sm transition pointer-coarse:min-h-11 ${
              active === p.key ? 'border-brand-600 bg-brand-50 font-medium text-brand-700' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-500">From</span>
        <input type="date" aria-label="From date" className={`${inputClass} !w-auto`} value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-500">To</span>
        <input type="date" aria-label="To date" className={`${inputClass} !w-auto`} value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
      </label>
      {showGroup && (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Group by</span>
          <select aria-label="Group by" className={`${inputClass} !w-auto`} value={range.groupBy} onChange={(e) => setRange((r) => ({ ...r, groupBy: e.target.value }))}>
            <option value="day">Day</option>
            <option value="month">Month</option>
          </select>
        </label>
      )}
    </div>
  );
}

function RevenueTab({ range }) {
  const { data, error, isFetching } = useQuery({
    queryKey: ['revenue', range.from, range.to, range.groupBy],
    queryFn: () => get('/reports/revenue', { from: range.from, to: range.to, groupBy: range.groupBy }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;

  const month = data.groupBy === 'month';
  const rows = data.series.map((b) => ({
    ...b,
    label: month ? formatMonth(b.key) : data.series.length <= 14 ? formatDay(b.key) : formatShort(b.key),
    fullLabel: month ? formatMonth(b.key) : formatDate(b.key),
  }));
  const best = rows.reduce((a, b) => (b.total > (a?.total ?? 0) ? b : a), null);
  const nothing = data.total === 0;

  return (
    <div className={isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'} data-testid="revenue-tab">
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card testId="rev-total" label="Collected" value={peso(data.total)} note={`${data.paymentCount} ${data.paymentCount === 1 ? 'payment' : 'payments'}`} />
        <Card testId="rev-cash" label="Cash" value={peso(data.byMethod.cash)} />
        <Card testId="rev-gcash" label="GCash" value={peso(data.byMethod.gcash)} />
        <Card testId="rev-other" label="Other" value={peso(data.byMethod.other)} />
        <Card testId="rev-best" label={month ? 'Best month' : 'Best day'} value={best ? peso(best.total) : '-'} note={best ? best.fullLabel : 'No payments in this range'} />
      </div>
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-1 text-base font-semibold">Money collected per {month ? 'month' : 'day'}</h2>
        <p className="mb-3 text-xs text-slate-500">Counted on the day each payment was received. A voided payment is removed.</p>
        {nothing ? (
          <EmptyState>No payments were received between {formatDate(data.from)} and {formatDate(data.to)}.</EmptyState>
        ) : (
          <RevenueChart rows={rows} height={300} ariaLabel={`Money collected per ${month ? 'month' : 'day'}, ${peso(data.total)} in total`} />
        )}
        <ChartTable
          caption={`Money collected per ${month ? 'month' : 'day'}`}
          rows={rows}
          columns={[
            { key: 'fullLabel', label: month ? 'Month' : 'Day' },
            { key: 'count', label: 'Payments', right: true },
            { key: 'total', label: 'Collected', right: true, render: (r) => peso(r.total) },
          ]}
        />
      </div>
    </div>
  );
}

function UtilizationTab({ range }) {
  const { data, error, isFetching } = useQuery({
    queryKey: ['utilization', range.from, range.to],
    queryFn: () => get('/reports/utilization', { from: range.from, to: range.to }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;

  return (
    <div className={isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'} data-testid="utilization-tab">
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card testId="util-overall" label="Overall utilization" value={data.overall.utilization === null ? '-' : `${data.overall.utilization}%`} note="Active courts only" />
        <Card testId="util-booked" label="Hours booked" value={data.overall.bookedHours} />
        <Card testId="util-available" label="Hours available" value={data.overall.availableHours} note={`${data.days} ${data.days === 1 ? 'day' : 'days'} × open hours`} />
        <Card testId="util-open" label="Open hours" value={`${hourLabel(data.openHour)} to ${hourLabel(data.closeHour)}`} note="From Settings" />
      </div>
      <div className="max-w-2xl rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-4 text-base font-semibold">By court</h2>
        <UtilizationRows courts={data.courts} />
        <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
          Booked hours are reserved, completed and no-show hours. Cancelled bookings free their hours. A court in maintenance is left out of the percentage.
        </p>
      </div>
    </div>
  );
}

function BookingTable({ items, today, showBalance = true, amountLabel = 'Balance', amountOf }) {
  const navigate = useNavigate();
  return (
    <DataTable
      rows={items}
      onRowClick={(r) => navigate(`/reservations/${r._id}`)}
      columns={[
        {
          key: 'customer',
          header: 'Customer',
          card: 'title',
          cell: (r) => (
            <>
              <span className="font-medium">{r.customer?.fullName}</span>
              {r.customer?.contactNumber && <span className="block text-xs text-slate-500">{r.customer.contactNumber}</span>}
            </>
          ),
        },
        { key: 'date', header: 'Date', nowrap: true, cell: (r) => (r.date === today ? 'Today' : formatDate(r.date)) },
        { key: 'time', header: 'Time', nowrap: true, cell: (r) => `${hourLabel(r.startHour)}–${hourLabel(r.endHour)}` },
        { key: 'court', header: 'Court', cell: (r) => r.court?.name },
        { key: 'total', header: 'Total', align: 'right', cell: (r) => peso(r.totalAmount) },
        { key: 'paid', header: 'Paid', align: 'right', cell: (r) => peso(r.amountPaid) },
        {
          key: 'amount',
          header: amountLabel,
          align: 'right',
          card: 'title',
          cell: (r) => <span className={`font-semibold ${showBalance ? 'text-red-600' : 'text-amber-700'}`}>{peso(amountOf(r))}</span>,
        },
        { key: 'overdue', header: '', align: 'right', card: 'title', cell: (r) => r.overdue && <Badge tone="red">Overdue</Badge> },
      ]}
    />
  );
}

// Shared by the Unpaid and Refunds tabs and by the tab label's count, so it is fetched once.
function useUnpaid() {
  const today = manilaToday();
  return { today, ...useQuery({ queryKey: ['unpaid', today], queryFn: () => get('/reports/unpaid', { date: today }), retry: false }) };
}

function UnpaidTab() {
  const { today, data, error } = useUnpaid();
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;

  return (
    <div data-testid="unpaid-tab">
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card testId="unpaid-balance" label="Total owed to you" value={peso(data.balance)} note={`${data.count} ${data.count === 1 ? 'reservation' : 'reservations'}`} />
        <Card testId="unpaid-overdue" label="Overdue" value={peso(data.overdueBalance)} note={`${data.overdueCount} already played`} />
      </div>

      <h2 className="mb-2 text-base font-semibold">Unpaid and partly paid</h2>
      {data.items.length === 0 ? (
        <EmptyState>Nothing outstanding. Every active reservation is paid up.</EmptyState>
      ) : (
        <>
          <BookingTable items={data.items} today={today} amountOf={(r) => r.balance} />
          {data.truncated && <p className="mt-2 text-xs text-slate-500">Showing the oldest {data.items.length} of {data.count}. The totals above cover all of them.</p>}
        </>
      )}
    </div>
  );
}

function RefundsTab() {
  const { today, data, error } = useUnpaid();
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;

  return (
    <div data-testid="refunds-tab">
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card testId="refund-total" label="Refunds due" value={peso(data.refundsDue.amount)} note={`${data.refundsDue.count} cancelled ${data.refundsDue.count === 1 ? 'booking' : 'bookings'}`} />
      </div>
      <p className="mb-3 max-w-2xl text-sm text-slate-500">
        Cancelled bookings that still have money on record. After you hand the money back, open the reservation and void the payment so it leaves your revenue.
      </p>
      {data.refundsDue.items.length === 0 ? (
        <EmptyState>No refunds waiting.</EmptyState>
      ) : (
        <BookingTable items={data.refundsDue.items} today={today} showBalance={false} amountLabel="Refund" amountOf={(r) => r.refundDue} />
      )}
    </div>
  );
}

// What the Export button downloads for each tab: the same numbers the tab shows.
function exportFor(tab, range, today) {
  if (tab === 'revenue') return { path: '/reports/revenue/export', query: { from: range.from, to: range.to, groupBy: range.groupBy } };
  if (tab === 'utilization') return { path: '/reports/utilization/export', query: { from: range.from, to: range.to } };
  return { path: tab === 'refunds' ? '/reports/refunds/export' : '/reports/unpaid/export', query: { date: today } };
}

export default function Reports() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'revenue';
  const today = manilaToday();
  const [range, setRange] = useState({ from: addDays(today, -29), to: today, groupBy: 'day' });
  const { data: unpaid } = useUnpaid(); // for the count on the Refunds due tab
  const refundCount = unpaid?.refundsDue.count ?? 0;

  return (
    <div>
      <PageHeader title="Reports" action={<ExportButton key={tab} {...exportFor(tab, range, today)} />} />
      <div role="tablist" aria-label="Reports" className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setParams(t.key === 'revenue' ? {} : { tab: t.key }, { replace: true })}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium ${
              tab === t.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
            {t.key === 'refunds' && refundCount > 0 && (
              <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800" data-testid="refund-count">
                {refundCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {(tab === 'revenue' || tab === 'utilization') && <Filters range={range} setRange={setRange} showGroup={tab === 'revenue'} />}
      {tab === 'revenue' && <RevenueTab range={range} />}
      {tab === 'utilization' && <UtilizationTab range={range} />}
      {tab === 'unpaid' && <UnpaidTab />}
      {tab === 'refunds' && <RefundsTab />}
      <p className="mt-6 text-xs text-slate-400">
        Revenue is money actually collected. <Link to="/reservations" className="inline-block py-3 underline">See all reservations</Link>
      </p>
    </div>
  );
}

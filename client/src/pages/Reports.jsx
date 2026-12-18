// Reports: Revenue (money collected), Utilization (hours booked), Unpaid and Refunds due. Pick a tab with ?tab=.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { ChartTable, RevenueChart, UtilizationRows } from '@/components/charts';
import ExportButton from '@/components/ExportButton';
import { useUnpaidReport } from '@/components/shell/hooks';
import { Badge, DataTable, EmptyState, ErrorState, FilterField, Loading, PageHeader, Tabs, filterCardClass, hourLabel, inputClass, peso } from '@/components/ui';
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

// The headline numbers as one tidy strip (hairlines between them) instead of a pile of separate cards.
// `cols` is how many sit side by side on a wide screen; on a phone they sit two by two, the first one across.
const COLS = { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5' };
function Figures({ children, cols, leadWide = false }) {
  return (
    <div className={`mb-5 grid gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 shadow-card ${cols === 1 ? 'grid-cols-1' : 'grid-cols-2'} ${COLS[cols]}`}>
      {Array.isArray(children) ? children.map((c, i) => (i === 0 && leadWide ? <div key={i} className="col-span-2 lg:col-span-1">{c}</div> : c)) : children}
    </div>
  );
}

function Figure({ label, value, note, testId, lead = false, tone = 'text-navy-900' }) {
  return (
    <div className="h-full bg-white p-4 sm:p-5" data-testid={testId}>
      <div className="text-sm text-slate-600">{label}</div>
      <div className={`num mt-0.5 font-bold ${tone} ${lead ? 'text-3xl' : 'text-2xl'}`}>{value}</div>
      {note && <div className="mt-0.5 text-xs text-slate-500">{note}</div>}
    </div>
  );
}

// Date range for Revenue and Utilization: quick presets, then the exact dates (and, for revenue, day or month totals).
// Same card, labels and control heights as the filters on Reservations.
function Filters({ range, setRange, showGroup }) {
  const today = manilaToday();
  const list = presets(today);
  const active = list.find((p) => p.from === range.from && p.to === range.to)?.key;
  return (
    <div className={filterCardClass} data-testid="report-filters">
      <div
        className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 [&::-webkit-scrollbar]:hidden"
        role="group"
        aria-label="Date range presets"
      >
        {list.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setRange((r) => ({ ...r, from: p.from, to: p.to, groupBy: p.groupBy }))}
            aria-pressed={active === p.key}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors pointer-coarse:h-11 ${
              active === p.key ? 'bg-navy-900 text-white' : 'bg-white text-navy-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 md:grid-cols-[repeat(3,minmax(0,12.5rem))] md:gap-4">
        <FilterField label="From">
          <input type="date" aria-label="From date" className={inputClass} value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
        </FilterField>
        <FilterField label="To">
          <input type="date" aria-label="To date" className={inputClass} value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
        </FilterField>
        {showGroup && (
          <FilterField label="Group by" className="col-span-2 md:col-span-1">
            <select aria-label="Group by" className={inputClass} value={range.groupBy} onChange={(e) => setRange((r) => ({ ...r, groupBy: e.target.value }))}>
              <option value="day">Day</option>
              <option value="month">Month</option>
            </select>
          </FilterField>
        )}
      </div>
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

  const today = manilaToday();
  const showsToday = !month && rows.some((r) => r.key === today);

  return (
    <div className={isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'} data-testid="revenue-tab">
      <Figures cols={5} leadWide>
        <Figure lead testId="rev-total" label="Collected" value={peso(data.total)} note={`${data.paymentCount} ${data.paymentCount === 1 ? 'payment' : 'payments'}`} />
        <Figure testId="rev-cash" label="Cash" value={peso(data.byMethod.cash)} />
        <Figure testId="rev-gcash" label="GCash" value={peso(data.byMethod.gcash)} />
        <Figure testId="rev-other" label="Other" value={peso(data.byMethod.other)} />
        <Figure testId="rev-best" label={month ? 'Best month' : 'Best day'} value={best ? peso(best.total) : '-'} note={best ? best.fullLabel : 'No payments in this range'} />
      </Figures>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:p-6">
        <h2 className="text-base font-bold">Money collected per {month ? 'month' : 'day'}</h2>
        <p className="mb-4 text-sm text-slate-600">Counted on the day each payment was received. A voided payment is removed.</p>
        {nothing ? (
          <EmptyState>No payments were received between {formatDate(data.from)} and {formatDate(data.to)}.</EmptyState>
        ) : (
          <>
            <RevenueChart rows={rows} todayKey={showsToday ? today : undefined} height={300} ariaLabel={`Money collected per ${month ? 'month' : 'day'}, ${peso(data.total)} in total`} />
            {showsToday && (
              <p className="mt-2 flex items-center gap-2 text-xs text-slate-600">
                <span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-lime-400 ring-1 ring-brand-700" />
                Today
              </p>
            )}
          </>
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
      <Figures cols={4}>
        <Figure lead testId="util-overall" label="Overall utilization" value={data.overall.utilization === null ? '-' : `${data.overall.utilization}%`} note="Active courts only" />
        <Figure testId="util-booked" label="Hours booked" value={data.overall.bookedHours} />
        <Figure testId="util-available" label="Hours available" value={data.overall.availableHours} note={`${data.days} ${data.days === 1 ? 'day' : 'days'} × open hours`} />
        <Figure testId="util-open" label="Open hours" value={`${hourLabel(data.openHour)} to ${hourLabel(data.closeHour)}`} note="From Settings" />
      </Figures>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:p-6">
        <h2 className="mb-4 text-base font-bold">By court</h2>
        <UtilizationRows courts={data.courts} />
        <p className="mt-5 border-t border-slate-100 pt-3 text-xs text-slate-500">
          Booked hours are reserved, completed and no-show hours. Cancelled bookings free their hours. A court in maintenance is left out of the percentage.
        </p>
      </div>
    </div>
  );
}

// Unpaid and refund lists. A table on tablets and up, a stack of cards on phones; either way a row opens the reservation.
// Read left to right: who, when (date, a Today or Overdue badge, the hours under it), where, then the money as one tight
// group on the right (Total, Paid, and the amount owed or to refund in bold).
function BookingTable({ items, today, showBalance = true, amountLabel = 'Balance', amountOf }) {
  // Wide screens: the badge sits beside the date. Narrower: under the hours, so the date and hours stay together.
  const badge = (r) => (r.overdue ? <Badge tone="red">Overdue</Badge> : r.date === today ? <Badge tone="green">Today</Badge> : null);
  return (
    <DataTable
      rows={items}
      rowHref={(r) => `/reservations/${r._id}`}
      columns={[
        {
          key: 'customer',
          header: 'Customer',
          card: 'title',
          cell: (r) => (
            <>
              <span className="font-semibold">{r.customer?.fullName}</span>
              {r.customer?.contactNumber && <span className="block text-xs font-normal text-slate-500">{r.customer.contactNumber}</span>}
            </>
          ),
        },
        {
          key: 'when',
          header: 'When',
          cell: (r) => (
            <>
              <span className="flex items-center gap-2">
                <span className="whitespace-nowrap">{formatDate(r.date)}</span>
                <span className="hidden lg:inline-flex">{badge(r)}</span>
              </span>
              <span className="num block text-xs text-slate-500">
                {hourLabel(r.startHour)}–{hourLabel(r.endHour)}
              </span>
              {badge(r) && <span className="mt-1 block lg:hidden">{badge(r)}</span>}
            </>
          ),
        },
        { key: 'court', header: 'Court', nowrap: true, cell: (r) => r.court?.name },
        { key: 'total', header: 'Total', align: 'right', card: 'hide', cell: (r) => peso(r.totalAmount) },
        ...(showBalance ? [{ key: 'paid', header: 'Paid', align: 'right', card: 'hide', cell: (r) => peso(r.amountPaid) }] : []),
        {
          key: 'amount',
          header: amountLabel,
          align: 'right',
          card: 'title',
          strong: true,
          cell: (r) => <span className={showBalance ? 'text-red-700' : 'text-[#8a5a00]'}>{peso(amountOf(r))}</span>,
        },
      ]}
    />
  );
}

// Shared by the Unpaid and Refunds tabs, the tab labels and the badge beside Reports in the menu, so it is fetched once.
const useUnpaid = useUnpaidReport;
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`;

function UnpaidTab() {
  const { today, data, error } = useUnpaid();
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;

  return (
    <div data-testid="unpaid-tab">
      <Figures cols={3} leadWide>
        <Figure lead testId="unpaid-balance" label="Total owed to you" value={peso(data.balance)} note={plural(data.count, 'reservation')} />
        <Figure
          testId="unpaid-overdue"
          label="Overdue"
          value={peso(data.overdueBalance)}
          note={`${data.overdueCount} already played`}
          tone={data.overdueBalance > 0 ? 'text-red-700' : undefined}
        />
        <Figure testId="unpaid-upcoming" label="Not yet played" value={peso(data.balance - data.overdueBalance)} note={plural(data.count - data.overdueCount, 'reservation')} />
      </Figures>

      <h2 className="mb-2 text-base font-bold">Unpaid and partly paid</h2>
      {data.items.length === 0 ? (
        <EmptyState>Nothing outstanding. Every active reservation is paid up.</EmptyState>
      ) : (
        <>
          <BookingTable items={data.items} today={today} amountOf={(r) => r.balance} />
          {data.truncated && <p className="mt-3 text-sm text-slate-600">Showing the oldest {data.items.length} of {data.count}. The totals above cover all of them.</p>}
        </>
      )}
    </div>
  );
}

function RefundsTab() {
  const { today, data, error } = useUnpaid();
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;
  // The cancelled booking that has waited longest for its money back (earliest booking date).
  const oldest = [...data.refundsDue.items].sort((a, b) => a.date.localeCompare(b.date) || a.startHour - b.startHour)[0];

  return (
    <div data-testid="refunds-tab">
      <Figures cols={3} leadWide>
        <Figure lead testId="refund-total" label="Refunds due" value={peso(data.refundsDue.amount)} note="Money still on cancelled bookings" tone={data.refundsDue.amount > 0 ? 'text-[#8a5a00]' : undefined} />
        <Figure testId="refund-bookings" label="Bookings to refund" value={data.refundsDue.count} note={data.refundsDue.count === 1 ? 'cancelled booking' : 'cancelled bookings'} />
        <Figure
          testId="refund-oldest"
          label="Oldest waiting"
          value={oldest ? formatShort(oldest.date) : '–'}
          note={oldest ? oldest.customer?.fullName ?? 'Cancelled booking' : 'Nothing waiting'}
        />
      </Figures>
      <p className="mb-3 max-w-2xl text-sm text-slate-600">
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
  const unpaidCount = unpaid?.count ?? 0;
  const pick = (key) => setParams(key === 'revenue' ? {} : { tab: key }, { replace: true });
  const tabList = TABS.map((t) =>
    t.key === 'unpaid' ? { ...t, count: unpaidCount, countTestId: 'unpaid-count' } : t.key === 'refunds' ? { ...t, count: refundCount, countTestId: 'refund-count' } : t,
  );

  return (
    <div>
      <PageHeader title="Reports" action={<ExportButton key={tab} {...exportFor(tab, range, today)} />} />
      <Tabs tabs={tabList} value={tab} onChange={pick} label="Reports" idPrefix="report-tab" panelId="report-panel" />

      <div role="tabpanel" id="report-panel" aria-labelledby={`report-tab-${tab}`}>
        {(tab === 'revenue' || tab === 'utilization') && <Filters range={range} setRange={setRange} showGroup={tab === 'revenue'} />}
        {tab === 'revenue' && <RevenueTab range={range} />}
        {tab === 'utilization' && <UtilizationTab range={range} />}
        {tab === 'unpaid' && <UnpaidTab />}
        {tab === 'refunds' && <RefundsTab />}
      </div>
      <p className="mt-6 text-sm text-slate-600">
        Revenue is money actually collected.{' '}
        <Link to="/reservations" className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline">
          See all reservations
        </Link>
      </p>
    </div>
  );
}

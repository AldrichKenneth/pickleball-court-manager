// Reports: Revenue (money collected), Utilization (hours booked), Unpaid and Refunds due. Pick a tab with ?tab=.
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { ChartTable, RevenueChart, UtilizationRows } from '@/components/charts';
import ExportButton from '@/components/ExportButton';
import { useUnpaidReport } from '@/components/shell/hooks';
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

// The headline numbers as one tidy strip (hairlines between them) instead of a pile of separate cards.
// `cols` is how many sit side by side on a wide screen; on a phone they sit two by two, the first one across.
const COLS = { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5' };
function Figures({ children, cols, leadWide = false }) {
  return (
    <div className={`mb-5 grid gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 shadow-card ${cols === 1 ? 'grid-cols-1' : 'grid-cols-2'} ${COLS[cols]}`}>
      {Array.isArray(children) ? children.map((c, i) => (i === 0 && leadWide ? <div key={i} className="col-span-2 lg:col-span-1">{c}</div> : c)) : children}
    </div>
  );
}

function Figure({ label, value, note, testId, lead = false }) {
  return (
    <div className="bg-white p-4 sm:p-5" data-testid={testId}>
      <div className="text-sm text-slate-600">{label}</div>
      <div className={`num mt-0.5 font-bold text-navy-900 ${lead ? 'text-3xl' : 'text-2xl'}`}>{value}</div>
      {note && <div className="mt-0.5 text-xs text-slate-500">{note}</div>}
    </div>
  );
}

// Two or three numbers in one slim card that is only as wide as it needs to be (on a phone: full width, side by side).
function SummaryStrip({ items }) {
  return (
    <div className={`mb-5 grid w-full gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 shadow-card sm:w-fit ${items.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
      {items.map((it) => (
        <div key={it.testId} className="bg-white px-5 py-3.5 sm:min-w-[11rem]" data-testid={it.testId}>
          <div className="text-sm text-slate-600">{it.label}</div>
          <div className={`num text-2xl font-bold leading-8 ${it.tone ?? 'text-navy-900'}`}>{it.value}</div>
          <div className="text-xs text-slate-500">{it.note}</div>
        </div>
      ))}
    </div>
  );
}

function Filters({ range, setRange, showGroup }) {
  const today = manilaToday();
  const list = presets(today);
  const active = list.find((p) => p.from === range.from && p.to === range.to)?.key;
  const small = 'mb-1 block text-xs font-semibold text-slate-600';
  return (
    <div className="mb-5 space-y-3" data-testid="report-filters">
      <div className="-mx-4 -my-1 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0" role="group" aria-label="Date range presets">
        {list.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setRange((r) => ({ ...r, from: p.from, to: p.to, groupBy: p.groupBy }))}
            aria-pressed={active === p.key}
            className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors pointer-coarse:h-11 ${
              active === p.key ? 'bg-navy-900 text-white' : 'bg-white text-navy-900 ring-1 ring-slate-300 hover:bg-slate-50'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className={`grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end`}>
        <label className="block">
          <span className={small}>From</span>
          <input type="date" aria-label="From date" className={`${inputClass} sm:!w-auto`} value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((r) => ({ ...r, from: e.target.value }))} />
        </label>
        <label className="block">
          <span className={small}>To</span>
          <input type="date" aria-label="To date" className={`${inputClass} sm:!w-auto`} value={range.to} min={range.from} onChange={(e) => e.target.value && setRange((r) => ({ ...r, to: e.target.value }))} />
        </label>
        {showGroup && (
          <label className="col-span-2 block sm:col-auto">
            <span className={small}>Group by</span>
            <select aria-label="Group by" className={`${inputClass} sm:!w-auto`} value={range.groupBy} onChange={(e) => setRange((r) => ({ ...r, groupBy: e.target.value }))}>
              <option value="day">Day</option>
              <option value="month">Month</option>
            </select>
          </label>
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
// Words and badges sit on the left, the money columns are packed together on the right.
function BookingTable({ items, today, showBalance = true, amountLabel = 'Balance', amountOf }) {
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
          key: 'date',
          header: 'Date',
          nowrap: true,
          cell: (r) => (
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              {r.date === today ? 'Today' : formatDate(r.date)}
              {r.overdue && <Badge tone="red">Overdue</Badge>}
              <span className="num hidden basis-full text-xs font-normal text-slate-500 md:max-lg:block">{hourLabel(r.startHour)}–{hourLabel(r.endHour)}</span>
            </span>
          ),
        },
        { key: 'time', header: 'Time', nowrap: true, cls: 'max-lg:md:hidden', cell: (r) => `${hourLabel(r.startHour)}–${hourLabel(r.endHour)}` },
        { key: 'court', header: 'Court', nowrap: true, cell: (r) => r.court?.name },
        ...(showBalance
          ? [
              { key: 'total', header: 'Total', align: 'right', card: 'hide', cell: (r) => peso(r.totalAmount) },
              { key: 'paid', header: 'Paid', align: 'right', card: 'hide', cell: (r) => peso(r.amountPaid) },
            ]
          : [{ key: 'total', header: 'Total', align: 'right', card: 'hide', cell: (r) => peso(r.totalAmount) }]),
        {
          key: 'amount',
          header: amountLabel,
          align: 'right',
          card: 'title',
          strong: true,
          cell: (r) => <span className={showBalance ? 'text-red-700' : 'text-amber-700'}>{peso(amountOf(r))}</span>,
        },
      ]}
    />
  );
}

// Shared by the Unpaid and Refunds tabs, the tab labels and the badge beside Reports in the menu, so it is fetched once.
const useUnpaid = useUnpaidReport;

function UnpaidTab() {
  const { today, data, error } = useUnpaid();
  if (error) return <ErrorState error={error} />;
  if (!data) return <Loading />;

  return (
    <div data-testid="unpaid-tab">
      <SummaryStrip
        items={[
          { testId: 'unpaid-balance', label: 'Total owed to you', value: peso(data.balance), note: `${data.count} ${data.count === 1 ? 'reservation' : 'reservations'}` },
          { testId: 'unpaid-overdue', label: 'Overdue', value: peso(data.overdueBalance), note: `${data.overdueCount} already played`, tone: data.overdueBalance > 0 ? 'text-red-700' : undefined },
        ]}
      />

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

  return (
    <div data-testid="refunds-tab">
      <SummaryStrip
        items={[{ testId: 'refund-total', label: 'Refunds due', value: peso(data.refundsDue.amount), note: `${data.refundsDue.count} cancelled ${data.refundsDue.count === 1 ? 'booking' : 'bookings'}` }]}
      />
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
  const counts = { unpaid: unpaidCount, refunds: refundCount };
  const tabs = useRef([]);
  // On a phone the strip scrolls sideways: keep the chosen tab in view.
  useEffect(() => {
    const el = tabs.current[TABS.findIndex((t) => t.key === tab)];
    const box = el?.parentElement;
    if (!box) return;
    // Bring the chosen tab fully into view, with the strip's own side padding.
    const left = el.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    if (left + el.offsetWidth > box.scrollLeft + box.clientWidth - 16) box.scrollLeft = left + el.offsetWidth - box.clientWidth + 16;
    else if (left < box.scrollLeft + 16) box.scrollLeft = Math.max(left - 16, 0);
  }, [tab, unpaidCount, refundCount]);

  const pick = (key) => setParams(key === 'revenue' ? {} : { tab: key }, { replace: true });
  // Arrow keys, Home and End move between the tabs (and open them), as a tab list should.
  const onKeyDown = (e) => {
    const i = TABS.findIndex((t) => t.key === tab);
    const next = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i - 1 + TABS.length) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    pick(TABS[next].key);
    tabs.current[next]?.focus();
  };

  return (
    <div>
      <PageHeader title="Reports" action={<ExportButton key={tab} {...exportFor(tab, range, today)} />} />
      <div role="tablist" aria-label="Reports" onKeyDown={onKeyDown} className="-mx-4 mb-5 flex gap-0 min-[420px]:gap-1 overflow-x-auto border-b border-slate-200 px-4 md:mx-0 md:px-0">
        {TABS.map((t, i) => (
          <button
            key={t.key}
            ref={(el) => (tabs.current[i] = el)}
            role="tab"
            type="button"
            id={`report-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls="report-panel"
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => pick(t.key)}
            className={`-mb-px inline-flex min-h-12 shrink-0 items-center whitespace-nowrap border-b-[3px] px-2.5 text-sm min-[420px]:px-4 font-semibold transition-colors ${
              tab === t.key ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-600 hover:text-navy-900'
            }`}
          >
            {t.label}
            {counts[t.key] > 0 && (
              <span className="ml-2 rounded-full bg-[#fff1cc] px-2 py-0.5 text-xs font-bold text-[#5a3b00]" data-testid={t.key === 'refunds' ? 'refund-count' : 'unpaid-count'}>
                {counts[t.key]}
              </span>
            )}
          </button>
        ))}
      </div>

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

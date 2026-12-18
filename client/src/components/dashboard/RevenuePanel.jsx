// Revenue: money collected per day (or per week for 90 days), with a total, the change since the period before,
// and a bar you can tap or hover to read. The same numbers are available as a table.
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Delta, Panel, PanelLink, Skeleton } from './bits';
import { ChartTable, niceTicks } from '@/components/charts';
import { ErrorState, peso, pesoCompact } from '@/components/ui';
import { get } from '@/api/client';
import { addDays, formatDay, formatShort } from '@/lib/dates';
import { PERIODS, pctChange, rangeLabel, splitPeriods, sum, weeklyBuckets } from '@/lib/dashboard';

const PAST = '#2e9455'; // court green
const TODAY = '#7acf27'; // pickleball lime, outlined so it still shows on white
const TODAY_EDGE = '#146a38';
const PICKED = '#146a38';
const GRID = '#e5e9f0';
const INK = '#566176';

function BarTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const r = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-lift">
      <div className="text-xs text-slate-600">{r.fullLabel}</div>
      <div className="num text-base font-bold">{peso(r.total)}</div>
      <div className="text-xs text-slate-600">{r.count} {r.count === 1 ? 'payment' : 'payments'}</div>
      {r.pending > 0 && <div className="num text-xs text-slate-600">{peso(r.pending)} still to collect</div>}
    </div>
  );
}

// "Wed 9" on two lines ("Wed" over "9") so seven labels never touch on a phone.
function DayTick({ x, y, payload }) {
  const [wd, d] = String(payload.value).split(' ');
  return (
    <text x={x} y={y + 12} textAnchor="middle" fontSize={11} fill={INK}>
      <tspan x={x}>{wd}</tspan>
      <tspan x={x} dy={13}>{d}</tspan>
    </text>
  );
}

function buildRows(period, current, pendingToday) {
  if (period === '90D') {
    return weeklyBuckets(current).map((w) => ({ ...w, label: formatShort(w.key), fullLabel: rangeLabel(w.key, w.to), pending: 0, isToday: false }));
  }
  return current.map((d, i) => ({
    ...d,
    label: period === '7D' ? formatDay(d.key) : formatShort(d.key),
    fullLabel: new Date(`${d.key}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }),
    isToday: i === current.length - 1,
    pending: i === current.length - 1 ? pendingToday : 0,
  }));
}

export default function RevenuePanel({ today, pendingToday = 0, className = '' }) {
  const [period, setPeriod] = useState('7D');
  const [picked, setPicked] = useState(null);
  const days = PERIODS[period];
  const from = addDays(today, -(days * 2 - 1));
  const { data, error } = useQuery({
    queryKey: ['revenue', from, today, 'day'],
    queryFn: () => get('/reports/revenue', { from, to: today, groupBy: 'day' }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  const { previous, current } = data ? splitPeriods(data.series, days) : { previous: [], current: [] };
  const rows = data ? buildRows(period, current, pendingToday) : [];
  const total = sum(current);
  const change = pctChange(total, sum(previous));
  const versus = previous.length ? `vs ${rangeLabel(previous[0].key, previous[previous.length - 1].key)}` : '';
  const ticks = niceTicks(Math.max(...rows.map((r) => r.total + r.pending), 0));
  const sel = picked !== null && rows[picked] ? rows[picked] : null;
  const unit = period === '90D' ? 'per week' : 'per day';
  const label = { '7D': 'last 7 days', '30D': 'last 30 days', '90D': 'last 90 days' }[period];

  return (
    <Panel
      id="revenue"
      title="Revenue"
      note={label}
      testId="week-chart"
      className={className}
      action={
        <div role="group" aria-label="Revenue period" className="inline-flex rounded-xl bg-slate-100 p-1">
          {Object.keys(PERIODS).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === period}
              onClick={() => {
                setPeriod(k);
                setPicked(null);
              }}
              className={`min-h-9 rounded-lg px-3 text-sm font-bold pointer-coarse:min-h-11 ${k === period ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-navy-900'}`}
            >
              {k}
            </button>
          ))}
        </div>
      }
    >
      {error && !data && <ErrorState error={error} />}
      {!data && !error && <Skeleton className="h-64" />}
      {data && (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="num text-3xl font-extrabold leading-none">{peso(total)}</span>
            <Delta value={change} versus={versus || 'No earlier period'} />
          </div>
          <p className="sr-only" aria-live="polite">
            Showing the {label}: {peso(total)} collected{change === null ? '' : `, ${change >= 0 ? 'up' : 'down'} ${Math.abs(change)} percent ${versus}`}.
          </p>
          <div role="img" aria-label={`Money collected ${unit}, ${label}, ${peso(total)} in total. The same numbers are in the table below.`} className="mt-3 h-52 sm:h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="22%" onClick={(s) => s?.activeIndex !== undefined && setPicked(Number(s.activeIndex))}>
                <defs>
                  <pattern id="still-to-collect" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width="6" height="6" fill="#f1f6ea" />
                    <line x1="0" y1="0" x2="0" y2="6" stroke="#8cc83f" strokeWidth="2" />
                  </pattern>
                </defs>
                <CartesianGrid vertical={false} stroke={GRID} />
                <YAxis width={44} tickLine={false} axisLine={false} tick={{ fill: INK, fontSize: 11 }} tickFormatter={pesoCompact} domain={[0, ticks[ticks.length - 1]]} ticks={ticks} />
                <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: GRID }} interval={period === '7D' ? 0 : period === '30D' ? 4 : 1} tick={period === '7D' ? <DayTick /> : { fill: INK, fontSize: 11 }} height={period === '7D' ? 34 : 24} />
                <Tooltip cursor={{ fill: '#eef1f6' }} content={<BarTip />} />
                <Bar dataKey="total" stackId="a" maxBarSize={28} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {rows.map((r, i) => (
                    <Cell key={r.key} fill={i === picked ? PICKED : r.isToday ? TODAY : PAST} stroke={r.isToday ? TODAY_EDGE : 'none'} strokeWidth={r.isToday ? 1.5 : 0} />
                  ))}
                </Bar>
                <Bar dataKey="pending" stackId="a" maxBarSize={28} radius={[4, 4, 0, 0]} fill="url(#still-to-collect)" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="num mt-1 min-h-5 text-sm text-slate-600" data-testid="revenue-readout">
            {sel ? (
              <>
                <b className="font-semibold text-navy-900">{sel.fullLabel}</b> · {peso(sel.total)} · {sel.count} {sel.count === 1 ? 'payment' : 'payments'}
              </>
            ) : (
              'Tap a bar to see its day.'
            )}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Colour key">
              <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: PAST }} />Collected</li>
              {period !== '90D' && (
                <>
                  <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm border" style={{ background: TODAY, borderColor: TODAY_EDGE }} />Today</li>
                  <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm border border-lime-500" style={{ background: 'repeating-linear-gradient(135deg,#8cc83f 0 2px,#f1f6ea 2px 5px)' }} />Still to collect today</li>
                </>
              )}
            </ul>
            <PanelLink to="/reports">Reports →</PanelLink>
          </div>
          <ChartTable
            caption={`Money collected ${unit}, ${label}`}
            rows={rows}
            columns={[
              { key: 'fullLabel', label: period === '90D' ? 'Week' : 'Day' },
              { key: 'count', label: 'Payments', right: true },
              { key: 'total', label: 'Collected', right: true, render: (r) => peso(r.total) },
            ]}
          />
        </>
      )}
    </Panel>
  );
}

// Charts for the dashboard and reports. Built to the data-viz rules: one series color, thin bars with a rounded
// data end, hairline grid, selective value labels (latest and highest), a hover tooltip on every bar, and a
// table view so every number is reachable without hovering.
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Badge, peso, pesoCompact } from '@/components/ui';

// The Pickle Yard greens: court green for the bars (3.8:1 on white, a graphic), pickleball lime for "today" with a
// dark green outline so it still reads on white, and navy ink for the few numbers written on the chart.
export const BAR = '#2e9455';
export const BAR_LATEST = '#146a38';
export const BAR_TODAY = '#7acf27';
const GRID = '#e3e8ef';
const TEXT_SECONDARY = '#566176';
const INK = '#0e1a3d';

// Round axis ticks (0, 500, 1000 ...) with at most about 5 steps, so the grid never lands on odd values like 1,650.
export function niceTicks(max) {
  if (!(max > 0)) return [0, 100];
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((x) => x >= raw);
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

function BarTooltip({ active, payload, valueFormatter = peso, detail }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-lift">
      <div className="text-xs text-slate-500">{row.fullLabel}</div>
      <div className="num text-base font-bold text-navy-900">{valueFormatter(row.total)}</div>
      {detail && <div className="text-xs text-slate-500">{detail(row)}</div>}
    </div>
  );
}

// rows: [{ key, label, fullLabel, total, count }] in order. The last bar is emphasised when `highlightLast`;
// the bar whose key equals `todayKey` is drawn in lime with a dark green outline.
export function RevenueChart({ rows, highlightLast = false, todayKey, height = 240, ariaLabel }) {
  const maxIndex = rows.reduce((best, r, i) => (r.total > (rows[best]?.total ?? -1) ? i : best), 0);
  const lastIndex = rows.length - 1;
  const ticks = niceTicks(Math.max(...rows.map((r) => r.total), 0));
  // Show every label when there are few bars, otherwise let the chart thin them out.
  const interval = rows.length <= 14 ? 0 : 'preserveStartEnd';

  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 22, right: 30, bottom: 0, left: 0 }} barCategoryGap="30%">
          <CartesianGrid vertical={false} stroke={GRID} strokeWidth={1} />
          <YAxis
            width={48}
            tickLine={false}
            axisLine={false}
            tick={{ fill: TEXT_SECONDARY, fontSize: 11 }}
            tickFormatter={pesoCompact}
            domain={[0, ticks[ticks.length - 1]]}
            ticks={ticks}
          />
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: GRID }} interval={interval} tick={{ fill: TEXT_SECONDARY, fontSize: 11 }} />
          <Tooltip cursor={{ fill: '#eef2f7' }} content={<BarTooltip detail={(r) => `${r.count} ${r.count === 1 ? 'payment' : 'payments'}`} />} />
          <Bar dataKey="total" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {rows.map((r, i) =>
              todayKey && r.key === todayKey ? (
                <Cell key={r.key ?? i} fill={BAR_TODAY} stroke={BAR_LATEST} strokeWidth={1.5} />
              ) : (
                <Cell key={r.key ?? i} fill={highlightLast && i === lastIndex ? BAR_LATEST : BAR} />
              ),
            )}
            {/* One number on the latest and on the highest bar only; every other value is in the tooltip and table. */}
            <LabelList
              dataKey="total"
              position="top"
              content={({ x, y, width, value, index }) =>
                (index === lastIndex || index === maxIndex) && value > 0 ? (
                  <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={11} fontWeight={700} fill={INK}>
                    {peso(value)}
                  </text>
                ) : null
              }
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// "Show as table" under any chart: the same numbers, reachable without hover.
export function ChartTable({ columns, rows, caption }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button type="button" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? 'Hide table' : 'Show as table'}
      </button>
      {open && (
        <div className="mt-1 max-h-72 overflow-auto rounded-xl border border-slate-200" tabIndex={0} role="region" aria-label={caption}>
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead className="sticky top-0 bg-slate-50 text-xs font-semibold text-slate-500">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} scope="col" className={`px-3 py-2 font-semibold ${c.right ? 'text-right' : ''}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, i) => (
                <tr key={r.key ?? i}>
                  {columns.map((c) => (
                    <td key={c.key} className={`num px-3 py-2 ${c.right ? 'text-right' : ''}`}>
                      {c.render ? c.render(r) : r[c.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const HATCH = 'repeating-linear-gradient(135deg,#e6e9ef 0 6px,#f2f4f8 6px 12px)';

// One row per court: name, a meter, the percentage, and "x of y hours". The track is the palest green; a court in
// maintenance shows a hatched track and no percentage. Two columns on wide screens so a dozen courts do not make a long scroll.
export function UtilizationRows({ courts, perDayNote }) {
  return (
    <ul className="grid gap-x-10 gap-y-5 md:grid-cols-2" data-testid="utilization-rows">
      {courts.map((c) => (
        <li key={c._id}>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-bold text-navy-900">
              {c.name} <span className="font-normal capitalize text-slate-500">· {c.type}</span>
            </span>
            {c.status === 'maintenance' ? <Badge tone="amber">Maintenance</Badge> : <span className="num font-bold text-navy-900">{c.utilization}%</span>}
          </div>
          <div
            className="mt-1.5 h-2.5 overflow-hidden rounded-full"
            style={{ background: c.status === 'maintenance' ? HATCH : '#dff3e5' }}
            role="meter"
            aria-label={`${c.name} utilization`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={c.utilization ?? 0}
            aria-valuetext={c.status === 'maintenance' ? 'In maintenance' : `${c.utilization}%, ${c.bookedHours} of ${c.availableHours} hours booked`}
          >
            {c.status !== 'maintenance' && <div className="h-full rounded-full" style={{ width: `${Math.min(c.utilization ?? 0, 100)}%`, background: BAR_LATEST }} />}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {c.status === 'maintenance' ? 'Not bookable until set back to active' : `${c.bookedHours} of ${c.availableHours} hours booked`}
            {c.status === 'maintenance' && c.bookedHours > 0 ? ` (${c.bookedHours} earlier bookings)` : ''}
          </div>
        </li>
      ))}
      {perDayNote && <li className="pt-1 text-xs text-slate-500">{perDayNote}</li>}
    </ul>
  );
}

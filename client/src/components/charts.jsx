// Charts for the dashboard and reports. Built to the data-viz rules: one series color, thin bars with a rounded
// data end, hairline grid, selective value labels (latest and highest), a hover tooltip on every bar, and a
// table view so every number is reachable without hovering.
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { peso, pesoCompact } from '@/components/ui';

// Brand greens, validated for contrast on white: the bars, and a darker step for the latest bar.
export const BAR = '#22a559';
export const BAR_LATEST = '#136e3a';
const GRID = '#E5E7EB';
const TEXT_SECONDARY = '#64748b';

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
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm shadow-md">
      <div className="text-xs text-slate-500">{row.fullLabel}</div>
      <div className="text-base font-semibold text-slate-900">{valueFormatter(row.total)}</div>
      {detail && <div className="text-xs text-slate-500">{detail(row)}</div>}
    </div>
  );
}

// rows: [{ label, fullLabel, total, count }] in order. The last bar is emphasised when `highlightLast`.
export function RevenueChart({ rows, highlightLast = false, height = 240, ariaLabel }) {
  const maxIndex = rows.reduce((best, r, i) => (r.total > (rows[best]?.total ?? -1) ? i : best), 0);
  const lastIndex = rows.length - 1;
  const ticks = niceTicks(Math.max(...rows.map((r) => r.total), 0));
  // Show every label when there are few bars, otherwise let the chart thin them out.
  const interval = rows.length <= 14 ? 0 : 'preserveStartEnd';

  return (
    <div role="img" aria-label={ariaLabel} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 22, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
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
          <Tooltip cursor={{ fill: '#f1f5f9' }} content={<BarTooltip detail={(r) => `${r.count} ${r.count === 1 ? 'payment' : 'payments'}`} />} />
          <Bar dataKey="total" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {rows.map((r, i) => (
              <Cell key={r.key ?? i} fill={highlightLast && i === lastIndex ? BAR_LATEST : BAR} />
            ))}
            {/* One number on the latest and on the highest bar only; every other value is in the tooltip and table. */}
            <LabelList
              dataKey="total"
              position="top"
              content={({ x, y, width, value, index }) =>
                (index === lastIndex || index === maxIndex) && value > 0 ? (
                  <text x={x + width / 2} y={y - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill="#1e293b">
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
      <button type="button" className="py-3 text-xs font-medium text-brand-700 hover:underline" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? 'Hide table' : 'Show as table'}
      </button>
      {open && (
        <div className="mt-2 max-h-64 overflow-auto rounded-md border border-slate-200">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={`px-3 py-2 ${c.right ? 'text-right' : ''}`}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, i) => (
                <tr key={r.key ?? i}>
                  {columns.map((c) => (
                    <td key={c.key} className={`px-3 py-1.5 ${c.right ? 'text-right' : ''}`}>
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

const HATCH = 'repeating-linear-gradient(135deg,#E1E5DD 0 6px,#EFF2EC 6px 12px)';

// One row per court: name, a meter, the percentage, and "x of y hours". The meter's track is a lighter
// step of the same green; a court in maintenance shows a hatched track and no percentage.
export function UtilizationRows({ courts, openHours, perDayNote }) {
  return (
    <ul className="space-y-4" data-testid="utilization-rows">
      {courts.map((c) => (
        <li key={c._id}>
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold text-slate-900">
              {c.name} <span className="font-normal capitalize text-slate-500">· {c.type}</span>
            </span>
            {c.status === 'maintenance' ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Maintenance</span>
            ) : (
              <span className="font-semibold">{c.utilization}%</span>
            )}
          </div>
          <div
            className="mt-1 h-2 overflow-hidden rounded-full"
            style={{ background: c.status === 'maintenance' ? HATCH : '#dcfce7' }}
            role="meter"
            aria-label={`${c.name} utilization`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={c.utilization ?? 0}
          >
            {c.status !== 'maintenance' && <div className="h-full rounded-full" style={{ width: `${Math.min(c.utilization ?? 0, 100)}%`, background: BAR }} />}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {c.status === 'maintenance' ? 'Not bookable until set back to active' : `${c.bookedHours} of ${c.availableHours} hours booked`}
            {c.status === 'maintenance' && c.bookedHours > 0 ? ` (${c.bookedHours} earlier bookings)` : ''}
          </div>
        </li>
      ))}
      {perDayNote && <li className="pt-1 text-xs text-slate-400">{perDayNote}</li>}
    </ul>
  );
}

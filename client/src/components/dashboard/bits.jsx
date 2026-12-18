// Small building blocks used across the dashboard.
import { Link } from 'react-router';

// A section of the dashboard: a white card with a title, an optional note beside it and an optional link at the right.
export function Panel({ title, note, badge, action, children, className = '', testId, id }) {
  return (
    <section aria-labelledby={id} className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:p-5 ${className}`} data-testid={testId}>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id={id} className="text-lg font-bold">
          {title}
        </h2>
        {badge}
        {note && <span className="text-sm text-slate-500">{note}</span>}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function PanelLink({ to, children }) {
  return (
    <Link to={to} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline">
      {children}
    </Link>
  );
}

const PILL = {
  paid: 'bg-brand-50 text-brand-800',
  partial: 'bg-amber-50 text-amber-900',
  unpaid: 'bg-red-50 text-red-800',
  overdue: 'bg-red-50 text-red-800',
  neutral: 'bg-slate-100 text-slate-700',
  navy: 'bg-navy-900 text-white',
};
const DOT = { paid: 'bg-brand-600', partial: 'bg-amber-600', unpaid: 'bg-red-600', overdue: 'bg-red-600', neutral: 'bg-slate-500', navy: 'bg-lime-400' };

// A short status with a dot. The words carry the meaning; the colour is extra.
export function Pill({ tone = 'neutral', children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[tone]} ${className}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} />
      {children}
    </span>
  );
}

// A bar that shows "how full": announced as a meter with its own sentence, e.g. "27 of 48 court-hours booked".
export function Meter({ value, max = 100, label, text, tone = 'brand', className = 'h-2' }) {
  const width = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const fill = { brand: 'bg-brand-600', lime: 'bg-lime-400', navy: 'bg-navy-900', red: 'bg-red-600' }[tone];
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} aria-valuetext={text} className={`overflow-hidden rounded-full bg-slate-200/80 ${className}`}>
      <div className={`h-full rounded-full ${fill}`} style={{ width: `${width}%` }} />
    </div>
  );
}

// "▲ 12%" with the direction in words for screen readers. Neutral ink: more money is not always "good news" to colour.
export function Delta({ value, versus }) {
  if (value === null || value === undefined) return <span className="text-sm text-slate-500">{versus}</span>;
  const up = value > 0;
  const flat = value === 0;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
      <span className="num inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 font-bold text-navy-900">
        <span aria-hidden="true">{flat ? '–' : up ? '▲' : '▼'}</span>
        <span className="sr-only">{flat ? 'No change,' : up ? 'Up' : 'Down'}</span>
        {Math.abs(value)}%
      </span>
      <span>{versus}</span>
    </span>
  );
}

// A tiny line of daily totals. Decorative: the numbers beside it say the same thing.
export function Sparkline({ values, className = 'h-8 w-24' }) {
  if (values.length < 2 || Math.max(...values) === 0) return null;
  const max = Math.max(...values);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, 28 - (v / max) * 26]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={className} aria-hidden="true" focusable="false">
      <polygon points={`0,30 ${line} 100,30`} fill="#7acf27" fillOpacity="0.18" />
      <polyline points={line} fill="none" stroke="#2e9455" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// Grey placeholder that keeps the card the same height while data loads.
export const Skeleton = ({ className = 'h-24' }) => <div aria-hidden="true" className={`animate-pulse rounded-xl bg-slate-200/70 ${className}`} />;

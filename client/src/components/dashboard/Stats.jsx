import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { Delta, Meter, Pill, Skeleton, Sparkline } from './bits';
import { pct } from '@/lib/dashboard';
import { peso } from '@/components/ui';

// The cards open something, so they answer the pointer: a 2px lift, a softer, deeper shadow fading in, a green-tinted
// border and the corner arrow nudging up and right (the motion lives in index.css, `.stat-card`). Touch screens have
// no hover, so the arrow is always there, faintly.
const cardClass =
  'stat-card group relative flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-card outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2 sm:p-5';

function Card({ to, label, testId, children }) {
  return (
    <Link to={to} className={cardClass} data-testid={testId}>
      <span className="text-sm font-semibold text-slate-600">{label}</span>
      <ArrowUpRight
        size={18}
        strokeWidth={2}
        aria-hidden="true"
        className="stat-arrow absolute right-4 top-4 text-slate-400 sm:right-5 sm:top-5"
      />
      {children}
    </Link>
  );
}

export function BookingsCard({ s, util }) {
  if (!s) return <Skeleton className="h-36" />;
  const count = s.reservationsToday.count;
  const booked = util?.overall?.bookedHours ?? s.reservationsToday.hours;
  const available = util?.overall?.availableHours ?? 0;
  const text = available > 0 ? `${booked} of ${available} court-hours booked` : `${booked} court-hours booked`;
  const short = available > 0 ? `${booked} of ${available} court-hours` : `${booked} court-hours`;
  return (
    <Card to="/reservations" label="Reservations today" testId="stat-reservations">
      <span className="num mt-2 text-3xl font-extrabold leading-none">
        {count} <span className="text-base font-semibold text-slate-600">{count === 1 ? 'booking' : 'bookings'}</span>
      </span>
      <span className="mt-2 text-sm text-slate-600">
        {short}
        {available > 0 && <span className="num font-bold text-navy-900"> · {pct(booked, available)}%</span>}
      </span>
      {available > 0 && <Meter className="mt-3 h-2" value={booked} max={available} label="Court-hours booked today" text={text} />}
    </Card>
  );
}

// What the "Received today" cards say under the big number: how the money came in, and how many payments it was.
const METHOD_LABEL = { cash: 'Cash', gcash: 'GCash', other: 'Other' };
const METHOD_ORDER = ['cash', 'gcash', 'other'];

function receivedDetail(s) {
  const count = s.paymentsToday ?? 0;
  if (!s.collectedToday || count === 0) return { empty: true, methods: [], count: 0 };
  const byMethod = s.collectedTodayByMethod ?? {};
  return {
    empty: false,
    methods: METHOD_ORDER.filter((m) => byMethod[m] > 0).map((m) => ({ key: m, label: METHOD_LABEL[m], amount: byMethod[m] })),
    count,
  };
}

// "Cash ₱120,000   GCash ₱158,200" then "64 payments". Each method stays on one line, so a narrow card stacks them cleanly (no separator dots, which would end up at the start of a wrapped line).
function ReceivedDetail({ detail, className = '', numClass = 'font-bold text-navy-900' }) {
  if (detail.empty) return <span className={className}>No payments yet today</span>;
  return (
    <span className={className}>
      <span className="flex flex-wrap gap-x-3">
        {detail.methods.map((m) => (
          <span key={m.key} className="whitespace-nowrap">
            {m.label} <span className={`num ${numClass}`}>{peso(m.amount)}</span>
          </span>
        ))}
      </span>
      <span className="mt-0.5 block">{detail.count} {detail.count === 1 ? 'payment' : 'payments'}</span>
    </span>
  );
}

export function CollectedCard({ s }) {
  if (!s) return <Skeleton className="h-36" />;
  return (
    <Card to="/reports" label="Received today" testId="stat-collected">
      <span className="num mt-2 text-3xl font-extrabold leading-none">{peso(s.collectedToday)}</span>
      <ReceivedDetail detail={receivedDetail(s)} className="mt-2 text-sm text-slate-600" />
    </Card>
  );
}

export function MonthCard({ s, daily, change, previousLabel }) {
  if (!s) return <Skeleton className="h-36" />;
  return (
    <Card to="/reports" label="This month" testId="stat-month">
      <div className="mt-2 flex items-end justify-between gap-3">
        <span className="num text-3xl font-extrabold leading-none">{peso(s.collectedMonth)}</span>
        <Sparkline values={(daily ?? []).map((d) => d.total)} />
      </div>
      <div className="mt-2">
        <Delta value={change} versus={change === null ? 'No earlier month to compare with' : `vs ${previousLabel}`} />
      </div>
    </Card>
  );
}

export function UnpaidCard({ s }) {
  if (!s) return <Skeleton className="h-36" />;
  const { balance, count, overdueCount, overdueBalance } = s.unpaid;
  const text = `${peso(overdueBalance)} overdue of ${peso(balance)}`;
  return (
    <Card to="/reports?tab=unpaid" label="Unpaid balance" testId="stat-unpaid">
      <span className={`num mt-2 text-3xl font-extrabold leading-none ${balance > 0 ? 'text-red-700' : ''}`}>{peso(balance)}</span>
      <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
        {count === 0 ? 'Everything is paid up' : `${count} ${count === 1 ? 'reservation' : 'reservations'}`}
        {overdueCount > 0 && <Pill tone="overdue">{overdueCount} overdue</Pill>}
      </span>
      {balance > 0 && <Meter className="mt-3 h-2" tone="red" value={overdueBalance} max={balance} label="Overdue share of the unpaid balance" text={text} />}
    </Card>
  );
}

// Phones: one dark summary card instead of two separate cards.
export function PhoneHero({ s, util, courtsInPlay, courtsTotal }) {
  if (!s) return <Skeleton className="h-52 bg-navy-800/80" />;
  const booked = util?.overall?.bookedHours ?? s.reservationsToday.hours;
  const available = util?.overall?.availableHours ?? 0;
  return (
    <div className="on-navy rounded-2xl bg-navy-900 p-5 text-white shadow-card" data-testid="stat-reservations">
      <div className="text-sm font-semibold text-[#c7cfe6]">Received today</div>
      <div className="num mt-1 text-4xl font-extrabold leading-none">{peso(s.collectedToday)}</div>
      <ReceivedDetail detail={receivedDetail(s)} className="mt-2 block text-sm text-[#c7cfe6]" numClass="font-bold text-white" />
      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-white/15 pt-4">
        <div>
          <dd className="num text-xl font-bold">{s.reservationsToday.count}</dd>
          <dt className="text-xs text-[#c7cfe6]">{s.reservationsToday.count === 1 ? 'booking' : 'bookings'}</dt>
        </div>
        <div>
          <dd className="num text-xl font-bold">{available > 0 ? `${booked}/${available}` : booked}</dd>
          <dt className="text-xs text-[#c7cfe6]">court-hours</dt>
        </div>
        <div>
          <dd className="num text-xl font-bold text-lime-400">{courtsTotal > 0 ? `${courtsInPlay} of ${courtsTotal}` : '–'}</dd>
          <dt className="text-xs text-[#c7cfe6]">courts in play</dt>
        </div>
      </dl>
    </div>
  );
}

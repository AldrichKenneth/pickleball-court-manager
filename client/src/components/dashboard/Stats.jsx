import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { Delta, Meter, Pill, Skeleton, Sparkline } from './bits';
import { pct } from '@/lib/dashboard';
import { peso } from '@/components/ui';

// The cards open something, so they answer the pointer: they lift a little, the shadow deepens, the border turns green
// and the corner arrow moves. Touch screens have no hover, so the arrow is always there, faintly. Reduced motion: no movement.
const cardClass =
  'group relative flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-1 hover:border-brand-500/60 hover:shadow-[0_10px_24px_rgb(14_26_61/0.12)] active:translate-y-0 active:shadow-card motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-5';

function Card({ to, label, testId, children }) {
  return (
    <Link to={to} className={cardClass} data-testid={testId}>
      <span className="text-sm font-semibold text-slate-600">{label}</span>
      <ArrowUpRight
        size={18}
        strokeWidth={2}
        aria-hidden="true"
        className="absolute right-4 top-4 text-slate-300 transition-[transform,color] duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand-600 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:translate-y-0 sm:right-5 sm:top-5"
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

export function CollectedCard({ s }) {
  if (!s) return <Skeleton className="h-36" />;
  const { collectedToday: got } = s;
  const due = s.reservationsToday.bookedAmount;
  const text = `${peso(got)} of ${peso(due)} booked today`;
  return (
    <Card to="/reports" label="Collected today" testId="stat-collected">
      <span className="num mt-2 text-3xl font-extrabold leading-none">{peso(got)}</span>
      <span className="mt-2 text-sm text-slate-600">
        {due > 0 ? (
          <>
            of {peso(due)} booked
            {got <= due && <span className="num font-bold text-navy-900"> · {pct(got, due)}%</span>}
          </>
        ) : (
          'Nothing booked for today yet'
        )}
      </span>
      {due > 0 && <Meter className="mt-3 h-2" tone="lime" value={got} max={due} label="Collected today" text={text} />}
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
  const got = s.collectedToday;
  const due = s.reservationsToday.bookedAmount;
  const booked = util?.overall?.bookedHours ?? s.reservationsToday.hours;
  const available = util?.overall?.availableHours ?? 0;
  return (
    <div className="on-navy rounded-2xl bg-navy-900 p-5 text-white shadow-card" data-testid="stat-reservations">
      <div className="text-sm font-semibold text-[#c7cfe6]">Collected today</div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="num text-4xl font-extrabold leading-none">{peso(got)}</span>
        {due > 0 && <span className="text-sm text-[#c7cfe6]">of {peso(due)} booked</span>}
      </div>
      {due > 0 && (
        <div className="mt-3 overflow-hidden rounded-full bg-white/15" role="meter" aria-label="Collected today" aria-valuemin={0} aria-valuemax={due} aria-valuenow={Math.min(got, due)} aria-valuetext={`${peso(got)} of ${peso(due)} booked today`}>
          <div className="h-2 rounded-full bg-lime-400" style={{ width: `${Math.min(100, pct(got, due))}%` }} />
        </div>
      )}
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

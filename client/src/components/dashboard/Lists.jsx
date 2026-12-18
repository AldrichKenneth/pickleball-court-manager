// "Needs attention" (unpaid bookings that want a payment) and "Up next" (what is playing and what comes next).
import { Link } from 'react-router';
import { Panel, PanelLink, Pill, Skeleton } from './bits';
import { hourLabel, peso } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import { inPlayBookings, shortCourt, upcomingBookings } from '@/lib/dashboard';

const dayDiff = (a, b) => Math.round((new Date(`${a}T00:00:00Z`) - new Date(`${b}T00:00:00Z`)) / 86_400_000);

// One sentence about when it is: "Starts in 20 min", "Today, 1 PM", or "Wed, Dec 16, 7 AM, 2 days late".
function whenText(r, today, nowHour, nowMinute) {
  const time = hourLabel(r.startHour);
  if (r.date === today) {
    const minutes = r.startHour * 60 - (nowHour * 60 + nowMinute);
    if (minutes > 0 && minutes < 60) return `Starts in ${minutes} min · ${time}`;
    if (minutes >= 60) return `Today · ${time}`;
    return `Played today · ${time}`;
  }
  const late = dayDiff(today, r.date);
  return `${formatDate(r.date).replace(/, \d{4}$/, '')} · ${time} · ${late} ${late === 1 ? 'day' : 'days'} late`;
}

export function NeedsAttention({ s, today, nowHour, nowMinute }) {
  if (!s) return <Panel id="needs" title="Needs attention" testId="needs-payment"><Skeleton className="h-40" /></Panel>;
  const items = s.needsPayment.slice(0, 4);
  const count = s.unpaid.count;
  return (
    <Panel
      id="needs"
      title="Needs attention"
      testId="needs-payment"
      badge={count > 0 && <span className="num rounded-full bg-red-700 px-2 py-0.5 text-xs font-bold text-white" aria-label={`${count} unpaid`}>{count}</span>}
      action={count > 0 && <PanelLink to="/reports?tab=unpaid">View all unpaid →</PanelLink>}
    >
      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600">All caught up. Every reservation is paid.</p>
      ) : (
        <ul className="-mx-2 divide-y divide-slate-100">
          {items.map((r) => (
            <li key={r._id}>
              <Link to={`/reservations/${r._id}`} className="flex min-h-14 items-center justify-between gap-3 rounded-xl px-2 py-2.5 hover:bg-slate-50">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="truncate text-sm font-bold">{r.customer?.fullName}</span>
                    {r.overdue ? <Pill tone="overdue">Overdue</Pill> : <Pill tone={r.paymentStatus === 'partial' ? 'partial' : 'unpaid'}>{r.paymentStatus === 'partial' ? 'Partial' : 'Unpaid'}</Pill>}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-slate-600">
                    {whenText(r, today, nowHour, nowMinute)} · {r.court?.name}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`num block text-sm font-extrabold ${r.overdue ? 'text-red-700' : ''}`}>{peso(r.balance)}</span>
                  <span className="block text-xs font-semibold text-brand-700">Collect</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const PAY_TONE = { paid: 'paid', partial: 'partial', unpaid: 'unpaid' };
const PAY_WORD = { paid: 'Paid', partial: 'Partial', unpaid: 'Unpaid' };

export function UpNext({ s, settings, nowHour }) {
  if (!s) return <Panel id="upnext" title="Up next" testId="up-next"><Skeleton className="h-40" /></Panel>;
  const playing = inPlayBookings(s.reservations, nowHour);
  const upcoming = upcomingBookings(s.reservations, nowHour);
  const shown = upcoming.slice(0, 4);
  const more = upcoming.length - shown.length;
  const peak = (h) => settings && h >= settings.peakStartHour && h < settings.peakEndHour;

  return (
    <Panel id="upnext" title="Up next" testId="up-next" note={more > 0 ? `${more} more today` : undefined} action={<PanelLink to="/reservations">All reservations →</PanelLink>}>
      {playing.length > 0 && (
        <ul className="on-navy mb-2 space-y-1.5 rounded-xl bg-navy-900 p-3 text-white" aria-label="Playing now">
          {playing.map((r) => (
            <li key={r._id}>
              <Link to={`/reservations/${r._id}`} className="flex items-center gap-3 rounded-lg text-sm">
                <span className="num flex h-7 min-w-9 items-center justify-center rounded-md bg-lime-400 px-1.5 text-xs font-extrabold text-navy-900">{shortCourt(r.court?.name)}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{r.customer?.fullName}</span>
                <span className="shrink-0 text-xs text-[#c7cfe6]">playing until {hourLabel(r.endHour)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-600">
          {playing.length > 0 ? 'No more bookings after this.' : s.reservations.length === 0 ? 'No bookings yet today.' : 'No more bookings today.'}{' '}
          <Link to="/schedule?book=1" className="font-semibold text-brand-700 hover:underline">
            New reservation
          </Link>
        </p>
      ) : (
        <ul className="-mx-2 divide-y divide-slate-100">
          {shown.map((r) => (
            <li key={r._id}>
              <Link to={`/reservations/${r._id}`} className="flex min-h-14 items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-slate-50">
                <span className="w-14 shrink-0">
                  <span className="num block text-sm font-extrabold">{hourLabel(r.startHour)}</span>
                  <span className="block text-xs text-slate-600">{r.hours} {r.hours === 1 ? 'hr' : 'hrs'}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{r.customer?.fullName}</span>
                  <span className="block truncate text-xs text-slate-600">
                    {r.court?.name}
                    {settings && ` · ${peak(r.startHour) ? 'Peak' : 'Off-peak'}`} · {peso(r.totalAmount)}
                  </span>
                </span>
                <Pill tone={PAY_TONE[r.paymentStatus] ?? 'neutral'}>{PAY_WORD[r.paymentStatus] ?? r.paymentStatus}</Pill>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

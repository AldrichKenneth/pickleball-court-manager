// The line under a screen's title on Dashboard and Schedule: today's date, the time now (Manila, ticking), and
// whether the venue is open, as a small coloured pill:
//   green  "Open until 10:00 PM"
//   amber  "Opens in 35 min · 6:00 AM" / "Closes in 20 min · 10:00 PM" (the last hour before either)
//   grey   "Opens at 6:00 AM" (earlier in the morning) / "Closed · opens 6:00 AM tomorrow"
// `children` adds a last, plainer piece (Schedule: "2 of 3 courts free now").
import { useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { manilaClock, useNow } from '@/components/shell/hooks';
import { manilaToday } from '@/lib/dates';

const longDate = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const at = (h) => `${((h + 11) % 12) + 1}:00 ${h % 24 < 12 ? 'AM' : 'PM'}`;
const span = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ''}`);

export function venuePill(settings, hour, minute) {
  if (!settings) return null;
  const { openHour, closeHour } = settings;
  if (openHour === 0 && closeHour === 24) return { tone: 'green', text: 'Open all day' };
  const nowMin = hour * 60 + minute;
  const toOpen = openHour * 60 - nowMin;
  const toClose = closeHour * 60 - nowMin;
  if (toOpen > 0) return toOpen <= 60 ? { tone: 'amber', text: `Opens in ${span(toOpen)} · ${at(openHour)}` } : { tone: 'grey', text: `Opens at ${at(openHour)}` };
  if (toClose > 0) return toClose <= 60 ? { tone: 'amber', text: `Closes in ${span(toClose)} · ${at(closeHour)}` } : { tone: 'green', text: `Open until ${at(closeHour)}` };
  return { tone: 'grey', text: `Closed · opens ${at(openHour)} tomorrow` };
}

const TONES = {
  green: { box: 'bg-brand-100 text-brand-800', dot: 'bg-brand-600' },
  amber: { box: 'bg-[#fff1cc] text-[#5a3b00]', dot: 'bg-[#c98a00]' },
  grey: { box: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400' },
};

export default function TodayLine({ children, className = '' }) {
  const now = useNow(15_000);
  const { hour, minute } = manilaClock(now);
  const today = manilaToday(now);
  const time = `${((hour + 11) % 12) + 1}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: () => get('/settings'), staleTime: 5 * 60_000 });
  const pill = venuePill(settings, hour, minute);
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${className}`} data-testid="today-line">
      <span className="text-sm font-medium text-slate-600 sm:text-[15px]">
        {longDate(today)} <span className="text-slate-400">·</span>{' '}
        <span className="num font-bold text-navy-900" data-testid="now-time">
          {time}
        </span>
      </span>
      {pill && (
        <span className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold ${TONES[pill.tone].box}`} data-testid="venue-pill">
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${TONES[pill.tone].dot}`} />
          {pill.text}
        </span>
      )}
      {children && <span className="text-[13px] text-slate-600">{children}</span>}
    </div>
  );
}

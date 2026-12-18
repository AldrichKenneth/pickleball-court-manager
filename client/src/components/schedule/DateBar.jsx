// Everything about choosing what the grid shows, in one card. Top row: step a day back or forward, tap the date to
// open the calendar, jump to today, or tap a day of the week. Second row (under a thin line): which courts to show.
// Today is always in its place (greyed out when you are on today), so nothing moves when you leave today.
import { useRef } from 'react';
import { CalendarDays } from 'lucide-react';
import DayStrip from '@/components/schedule/DayStrip';
import { addDays } from '@/lib/dates';

// "Tue, Dec 15", with the year only when it is not this year, so it fits a phone without cutting.
const niceDate = (d, today) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: d.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
    timeZone: 'UTC',
  });

// Every segment of the switcher: same height, same hover, a hairline between them.
const segment = 'flex h-11 shrink-0 items-center justify-center text-navy-900 transition-colors hover:bg-slate-100 active:bg-slate-200 disabled:cursor-default disabled:text-slate-400 disabled:hover:bg-transparent';
const arrow = `${segment} w-11 text-2xl leading-none`;

export default function DateBar({ date, today, onPick, children }) {
  const picker = useRef(null);
  const isToday = date === today;
  const step = (n) => onPick(addDays(date, n));
  const openCalendar = () => {
    try {
      picker.current.showPicker();
    } catch {
      picker.current.click();
    }
  };
  return (
    <section aria-label="Choose a day and courts" className="rounded-2xl border border-slate-200 bg-white p-2 shadow-card lg:p-3" data-testid="date-bar">
      <div className="lg:flex lg:items-center lg:gap-4">
        <div className="relative flex min-w-0 items-center divide-x divide-slate-200 overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-200 lg:shrink-0">
          <button type="button" onClick={() => step(-1)} aria-label="Previous day" className={arrow}>
            <span aria-hidden="true">‹</span>
          </button>
          <button
            type="button"
            onClick={openCalendar}
            aria-label={`${niceDate(date, today)}. Pick another date.`}
            className={`${segment} min-w-0 flex-1 gap-2 px-3 text-base font-bold lg:w-[13.5rem] lg:flex-none`}
          >
            <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-brand-700" />
            <span className="truncate" data-testid="shown-date">
              {niceDate(date, today)}
            </span>
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next day" className={arrow}>
            <span aria-hidden="true">›</span>
          </button>
          <button type="button" onClick={() => onPick(today)} disabled={isToday} className={`${segment} px-4 text-sm font-semibold`} data-testid="today-button">
            Today
          </button>
          <input
            ref={picker}
            type="date"
            tabIndex={-1}
            aria-hidden="true"
            value={date}
            onChange={(e) => e.target.value && onPick(e.target.value)}
            className="pointer-events-none absolute inset-x-12 bottom-0 h-px opacity-0"
          />
        </div>
        <DayStrip className="mt-2 lg:mt-0 lg:flex-1" date={date} today={today} onPick={onPick} />
      </div>
      {children && <div className="mt-2 border-t border-slate-100 pt-2 lg:mt-3 lg:pt-3">{children}</div>}
    </section>
  );
}

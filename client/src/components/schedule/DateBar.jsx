// Everything about choosing the day, in one card: step a day back or forward, tap the date to open the calendar,
// jump back to today, or tap a day of the week. Phones stack it; wide screens put it in one row.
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

const arrow =
  'flex h-11 w-11 shrink-0 items-center justify-center text-2xl leading-none text-navy-900 transition-colors hover:bg-slate-100 active:bg-slate-200 disabled:opacity-40';

export default function DateBar({ date, today, onPick }) {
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
    <section aria-label="Choose a day" className="rounded-2xl border border-slate-200 bg-white p-2 shadow-card lg:flex lg:items-center lg:gap-4 lg:p-3">
      <div className="flex items-center gap-2 lg:shrink-0">
        <div className="relative flex min-w-0 flex-1 items-center overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-300 lg:flex-none">
          <button type="button" onClick={() => step(-1)} aria-label="Previous day" className={`${arrow} border-r border-slate-200`}>
            <span aria-hidden="true">‹</span>
          </button>
          <button
            type="button"
            onClick={openCalendar}
            aria-label={`${niceDate(date, today)}. Pick another date.`}
            className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 px-3 text-base font-bold text-navy-900 transition-colors hover:bg-slate-100 active:bg-slate-200 lg:min-w-[13.5rem]"
          >
            <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-brand-700" />
            <span className="truncate" data-testid="shown-date">
              {niceDate(date, today)}
            </span>
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next day" className={`${arrow} border-l border-slate-200`}>
            <span aria-hidden="true">›</span>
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
        {!isToday && (
          <button
            type="button"
            onClick={() => onPick(today)}
            className="h-11 shrink-0 rounded-xl bg-brand-50 px-4 text-sm font-semibold text-brand-700 ring-1 ring-inset ring-brand-200 transition-colors hover:bg-brand-100"
          >
            Today
          </button>
        )}
      </div>
      <DayStrip className="mt-2 lg:mt-0 lg:flex-1" date={date} today={today} onPick={onPick} />
    </section>
  );
}

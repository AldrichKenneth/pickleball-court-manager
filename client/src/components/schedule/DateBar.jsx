// Everything about choosing what the grid shows, in one card. Top row: Today (greyed out when you are on today),
// a day back or forward, the date (tap it for the calendar), then the days of the week. Second row, under a thin
// line: which courts to show. Nothing appears or disappears when you change day, so nothing shifts.
import { useRef } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleCheck } from 'lucide-react';
import DayStrip from '@/components/schedule/DayStrip';
import { addDays } from '@/lib/dates';

const fmt = (d, opts) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
// "Saturday, Dec 19" from tablets up, "Sat, Dec 19" on phones; the year only when it is not this year.
const dateText = (d, today, weekday) => fmt(d, { weekday, month: 'short', day: 'numeric', year: d.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' });

const arrow = 'flex h-11 w-11 items-center justify-center text-navy-900 transition-colors hover:bg-slate-50 active:bg-slate-100 pointer-coarse:h-11 max-[379px]:w-10';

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
    <section aria-label="Choose a day and courts" className="rounded-2xl border border-slate-200 bg-white shadow-card" data-testid="date-bar">
      <div className="px-3 pb-3 pt-3 lg:flex lg:items-center lg:gap-4 lg:px-5 lg:pb-4 lg:pt-5">
        <div className="relative flex min-w-0 items-center gap-2 lg:shrink-0 lg:gap-3">
          <button
            type="button"
            onClick={() => onPick(today)}
            disabled={isToday}
            data-testid="today-button"
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-navy-900 ring-1 ring-inset ring-slate-200 transition-colors hover:bg-slate-50 disabled:bg-slate-50 disabled:text-slate-500 disabled:hover:bg-slate-50 lg:px-3.5"
          >
            <CircleCheck size={17} strokeWidth={2} aria-hidden="true" className="hidden text-brand-600 min-[400px]:block" />
            Today
          </button>
          <div className="flex shrink-0 divide-x divide-slate-200 overflow-hidden rounded-xl ring-1 ring-inset ring-slate-200">
            <button type="button" onClick={() => step(-1)} aria-label="Previous day" className={arrow}>
              <ChevronLeft size={18} strokeWidth={2.25} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Next day" className={arrow}>
              <ChevronRight size={18} strokeWidth={2.25} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={openCalendar}
            className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-2 text-[15px] font-extrabold text-navy-900 transition-colors hover:bg-slate-50 lg:flex-none lg:justify-start lg:px-2.5 lg:text-[17px]"
          >
            <CalendarDays size={19} strokeWidth={2} aria-hidden="true" className="shrink-0 text-brand-600" />
            <span className="truncate" data-testid="shown-date">
              <span className="md:hidden">{dateText(date, today, 'short')}</span>
              <span className="hidden md:inline">{dateText(date, today, 'long')}</span>
            </span>
            <ChevronDown size={17} strokeWidth={2.25} aria-hidden="true" className="hidden shrink-0 text-brand-600 min-[400px]:block" />
            <span className="sr-only">. Pick another date.</span>
          </button>
          <input
            ref={picker}
            type="date"
            tabIndex={-1}
            aria-hidden="true"
            value={date}
            onChange={(e) => e.target.value && onPick(e.target.value)}
            className="pointer-events-none absolute bottom-0 right-0 h-px w-40 opacity-0"
          />
        </div>
        <span aria-hidden="true" className="hidden h-11 w-px shrink-0 bg-slate-200 lg:block" />
        <DayStrip className="mt-4 lg:mt-0 lg:flex-1" date={date} today={today} onPick={onPick} />
      </div>
      {children && <div className="border-t border-slate-100 px-3 py-3 lg:px-5">{children}</div>}
    </section>
  );
}

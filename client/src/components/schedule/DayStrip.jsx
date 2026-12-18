// The days of the week that holds the chosen day, as seven even tiles. Tap one to see that day.
import { weekOf } from '@/lib/schedule';

const wd = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const long = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

export default function DayStrip({ date, today, onPick, className = '' }) {
  return (
    <div role="group" aria-label="Days of this week" className={`grid grid-cols-7 gap-1.5 ${className}`}>
      {weekOf(date).map((d) => {
        const sel = d === date;
        const isToday = d === today;
        return (
          <button
            key={d}
            type="button"
            onClick={() => onPick(d)}
            aria-pressed={sel}
            aria-label={`${wd(d)} ${Number(d.slice(8, 10))}, ${long(d)}${isToday ? ', today' : ''}`}
            data-testid={`day-${d}`}
            className={`relative flex h-14 min-w-0 flex-col items-center justify-center rounded-xl text-center transition-colors ${
              sel ? 'bg-navy-900 text-white shadow-[0_3px_8px_rgb(14_26_61/0.28)]' : 'bg-slate-50 text-navy-900 ring-1 ring-slate-200 hover:bg-slate-100'
            }`}
          >
            <span className={`text-[11px] font-semibold leading-3 ${sel ? 'text-white/80' : 'text-slate-500'}`}>{wd(d)}</span>{' '}
            <span className="num mt-0.5 text-base font-bold leading-5">{Number(d.slice(8, 10))}</span>
            {isToday && <span aria-hidden="true" className={`absolute bottom-1 h-1.5 w-1.5 rounded-full ${sel ? 'bg-lime-400' : 'bg-brand-600'}`} />}
          </button>
        );
      })}
    </div>
  );
}

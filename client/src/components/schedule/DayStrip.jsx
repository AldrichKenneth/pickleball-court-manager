// The days of the week that holds the chosen day: plain day names and numbers, no boxes. The chosen day is navy;
// today carries a small lime "TODAY" tag, chosen or not.
import { weekOf } from '@/lib/schedule';

const wd = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const long = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

export default function DayStrip({ date, today, onPick, className = '' }) {
  return (
    <div role="group" aria-label="Days of this week" className={`grid grid-cols-7 gap-1 lg:gap-1.5 ${className}`}>
      {weekOf(date).map((d) => {
        const sel = d === date;
        const isToday = d === today;
        return (
          <button
            key={d}
            type="button"
            onClick={() => onPick(d)}
            aria-pressed={sel}
            data-testid={`day-${d}`}
            className={`relative flex h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl text-center transition-colors lg:h-[58px] ${
              sel ? 'bg-navy-900 text-white shadow-[0_6px_16px_rgb(14_26_61/0.28)]' : 'text-navy-900 hover:bg-slate-100'
            }`}
          >
            {isToday && (
              <span aria-hidden="true" className="absolute -top-2.5 left-1/2 h-[18px] -translate-x-1/2 rounded-full bg-lime-400 px-1.5 text-[9px] font-extrabold leading-[18px] tracking-[0.08em] text-navy-900 lg:px-2 lg:text-[10px]">
                TODAY
              </span>
            )}
            <span className={`text-[10px] font-bold uppercase leading-3 tracking-[0.08em] lg:text-[11px] ${sel ? 'text-lime-200' : 'text-slate-500'}`}>{wd(d)}</span>{' '}
            <span className="num text-[17px] font-extrabold leading-5 lg:text-xl">{Number(d.slice(8, 10))}</span>
            <span className="sr-only">{`, ${long(d)}${isToday ? ', today' : ''}`}</span>
          </button>
        );
      })}
    </div>
  );
}

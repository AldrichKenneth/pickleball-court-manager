// The day grid: courts across, hours down. Bookings are blocks that span their hours, free hours are quiet
// white cells you click to book, a NOW line crosses today, and the court names and times stay put while you scroll.
// It is a real <table> (rowSpan makes the blocks tall), so screen readers can move by court and by hour.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { House, Plus, Sun } from 'lucide-react';
import { hourLabel, peso } from '@/components/ui';
import { ROW, arrowTarget, blockLine, courtItems, isInteractive, payWord } from '@/lib/schedule';

// Look of each kind of booking. The coloured bar on the left follows the payment; the fill follows the progress.
const KIND = {
  inplay: { box: 'bg-navy-900 text-white', sub: 'text-white/85', bar: { paid: '#7acf27', partial: '#fbbf24', unpaid: '#f87171' } },
  paid: { box: 'bg-brand-100 text-navy-900', sub: 'text-brand-800', bar: { paid: '#1b8045' } },
  partial: { box: 'bg-[#fff1cc] text-navy-900', sub: 'text-[#5a3b00]', bar: { partial: '#b45309' } },
  unpaid: { box: 'bg-[#fde8e6] text-navy-900', sub: 'text-[#8a1f19]', bar: { unpaid: '#c2413b' } },
  done: { box: 'bg-slate-100 text-navy-800', sub: 'text-slate-500', bar: { paid: '#606c82', partial: '#606c82', unpaid: '#606c82' } },
  noshow: { box: 'bg-slate-100 text-navy-800', sub: 'text-slate-500', bar: { paid: '#606c82', partial: '#606c82', unpaid: '#606c82' } },
};
const HATCH = 'repeating-linear-gradient(135deg, #e6e9ef 0 7px, #f2f4f8 7px 14px)';

const range = (b) => (b.hours > 1 ? `${hourLabel(b.start)}–${hourLabel(b.end)}` : hourLabel(b.start));

function Block({ b, court, selected, onOpen, roving }) {
  const k = KIND[b.kind];
  const bar = k.bar[b.paymentStatus] ?? Object.values(k.bar)[0];
  const line = blockLine(b, peso);
  const label = `${b.customerName}, ${court.name}, ${hourLabel(b.start)} to ${hourLabel(b.end)}, ${b.kind === 'inplay' ? 'playing now, ' : ''}${
    b.kind === 'done' ? 'completed' : b.kind === 'noshow' ? 'no-show' : payWord(b)
  }. Open details.`;
  return (
    <button
      type="button"
      data-cell
      data-ci={roving.ci}
      data-start={b.start}
      tabIndex={roving.active ? 0 : -1}
      onClick={() => b.reservation && onOpen(b.reservation._id)}
      style={{ height: b.hours * ROW - 7, borderLeftColor: bar }}
      className={`@container flex w-full min-w-0 flex-col justify-start gap-0.5 overflow-hidden rounded-lg border-l-[5px] px-2 py-1.5 text-left transition-shadow hover:shadow-card ${k.box} ${
        selected ? 'ring-2 ring-brand-600 ring-offset-2' : ''
      }`}
    >
      <span className="truncate text-[13px] font-bold leading-4">{b.customerName}</span>
      <span className={`truncate text-xs leading-4 ${k.sub}`}>
        {line.words}
        {line.money && (
          <>
            {' · '}
            {line.money}
            <span className="hidden @[7.25rem]:inline"> due</span>
          </>
        )}
      </span>
      {b.hours > 1 && <span className={`num truncate text-xs leading-4 ${k.sub}`}>{range(b)}</span>}
      {/* The visible words open the button's name; the full sentence follows for screen readers. */}
      <span className="sr-only">. {label}</span>
    </button>
  );
}

// A court's day in its column header: name and indoor/outdoor, its two rates, and how full the day is.
// Booked hours count reserved, completed and no-show bookings (cancelled ones free their hours), as Reports does.
const BOOKED = new Set(['reserved', 'completed', 'no_show']);
function CourtHead({ court }) {
  const open = court.hours.length;
  const booked = court.hours.filter((c) => c.state === 'booked' && BOOKED.has(c.reservation?.status ?? 'reserved')).length;
  const pct = open ? Math.round((booked / open) * 100) : 0;
  const outdoor = court.type !== 'indoor';
  const Icon = outdoor ? Sun : House;
  return (
    <div className="@container min-w-0">
      {/* Name and the indoor/outdoor pill share a line on desktop; in the narrower phone and tablet columns the pill
          sits under the name in every column, so the headers stay the same height. */}
      <div className="flex min-w-0 flex-col items-start gap-1 @[8.75rem]:flex-row @[8.75rem]:items-center @[8.75rem]:gap-1.5">
        <span className="max-w-full truncate text-[15px] font-bold leading-5 text-navy-900">{court.name}</span>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-1.5 py-px text-[11px] font-semibold leading-4 text-slate-600 ring-1 ring-inset ring-slate-200">
          <Icon size={11} strokeWidth={2.25} aria-hidden="true" className="text-brand-700" />
          {outdoor ? 'Outdoor' : 'Indoor'}
        </span>
      </div>
      {/* One line when the column is wide enough, two short lines when it is not. */}
      <div className="mt-1 text-xs leading-4 text-slate-500">
        <span className="block whitespace-nowrap @[12.5rem]:inline">
          <span className="num font-semibold text-navy-900">{peso(court.offPeakRate)}</span>
          <span className="@[12.5rem]:hidden"> off-peak</span>
          <span className="hidden @[12.5rem]:inline">/hr off-peak</span>
        </span>
        <span className="hidden @[12.5rem]:inline"> · </span>
        <span className="block whitespace-nowrap @[12.5rem]:inline">
          <span className="num font-semibold text-navy-900">{peso(court.peakRate)}</span>
          <span className="@[12.5rem]:hidden"> peak</span>
          <span className="hidden @[12.5rem]:inline">/hr peak</span>
        </span>
      </div>
      {court.status === 'active' ? (
        <div className="mt-1.5 flex max-w-[16rem] items-center gap-2">
          <span aria-hidden="true" className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200">
            <span className="block h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
          </span>
          <span className="num shrink-0 whitespace-nowrap text-[11px] font-semibold leading-4 text-slate-600">
            {booked} {booked === 1 ? 'hr' : 'hrs'} · {pct}%<span className="sr-only"> booked</span>
          </span>
        </div>
      ) : (
        <span className="mt-1.5 inline-flex rounded-full bg-[#fff1cc] px-2 py-px text-[11px] font-semibold leading-4 text-[#5a3b00]">Maintenance</span>
      )}
    </div>
  );
}

function FreeCell({ it, court, peak, selected, onFree, date, roving, linePos }) {
  // The "now" line crosses this hour's cell: keep the hover label clear of it (above or below).
  const place = linePos == null ? 'items-center' : linePos > 0.5 ? 'items-start pt-1.5' : 'items-end pb-1.5';
  return (
    <button
      type="button"
      data-cell
      data-ci={roving.ci}
      data-start={it.start}
      tabIndex={roving.active ? 0 : -1}
      onClick={() => onFree({ court: court._id, date, startHour: it.start, endHour: it.start + 1 })}
      className={`group flex w-full ${place} justify-center text-xs font-semibold transition-colors hover:bg-brand-50 ${
        selected ? 'bg-brand-50 ring-2 ring-inset ring-brand-600' : peak ? 'bg-peak' : 'bg-white'
      }`}
      style={{ height: ROW - 1 }}
    >
      <span className="sr-only">{`${court.name}, free at ${hourLabel(it.start)}, ${peso(it.rate)}. Book.`}</span>
      {/* On hover or focus: a plus in a small white circle, nothing else. Touch screens get a faint "+" all the time. */}
      <span aria-hidden="true" className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-300 opacity-0 transition-opacity group-hover:bg-white group-hover:text-brand-700 group-hover:opacity-100 group-hover:shadow-[0_1px_2px_rgb(14_26_61/0.12)] group-hover:ring-1 group-hover:ring-brand-600/25 group-focus-visible:bg-white group-focus-visible:text-brand-700 group-focus-visible:opacity-100 group-focus-visible:ring-1 group-focus-visible:ring-brand-600/25 pointer-coarse:opacity-100">
        <Plus size={16} strokeWidth={2.25} />
      </span>
    </button>
  );
}

export default function Grid({ day, courts, nowFrac, selectedBlockId, selectedSlot, onOpen, onFree }) {
  const scroller = useRef(null);
  const isToday = day.date === day.now.date;
  const hours = day.courts[0]?.hours.map((c) => c.hour) ?? [];
  const firstHour = hours[0] ?? 0;
  const { peakStartHour, peakEndHour } = day.settings;

  const cols = useMemo(
    () => courts.map((court) => ({ court, items: courtItems(court, day.now.hour, isToday) })),
    [courts, day.now.hour, isToday],
  );

  // One Tab stop for the whole grid; arrow keys move between slots (a day can hold 200 of them).
  const [activeKey, setActiveKey] = useState(null);
  const flat = cols.flatMap((c, ci) => c.items.filter(isInteractive).map((it) => ({ ci, it })));
  const activeFlat = flat.find((f) => f.it.id === activeKey) ?? flat[0];
  const onKeyDown = (e) => {
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const el = e.target.closest?.('[data-cell]');
    if (!el) return;
    const ci = Number(el.dataset.ci);
    const start = Number(el.dataset.start);
    const from = cols[ci]?.items.find((it) => it.start === start);
    if (!from) return;
    const to = arrowTarget(cols, ci, from, e.key);
    e.preventDefault();
    if (!to) return;
    setActiveKey(to.item.id);
    requestAnimationFrame(() => scroller.current?.querySelector(`[data-ci="${to.ci}"][data-start="${to.item.start}"]`)?.focus());
  };

  // Opening on today brings the current hour into view. Only when the day changes, not on every minute refresh.
  const dayKey = day.date;
  useEffect(() => {
    const box = scroller.current;
    if (!box || !isToday) return;
    box.scrollTop = Math.max((nowFrac - firstHour) * ROW - ROW * 1.5, 0);
    box.scrollLeft = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey]);

  // The header's height depends on the column width (rates on one line or two), so the NOW line measures it.
  const head = useRef(null);
  const [headH, setHeadH] = useState(76);
  useLayoutEffect(() => {
    const el = head.current;
    if (!el) return;
    const measure = () => setHeadH(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (hours.length === 0) return null;
  const nowTop = isToday && nowFrac >= firstHour && nowFrac < hours[hours.length - 1] + 1 ? headH + (nowFrac - firstHour) * ROW : null;

  return (
    <div
      ref={scroller}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      role="region"
      aria-label="Court schedule. Arrow keys move between slots."
      data-testid="schedule-scroller"
      className="min-h-0 flex-1 overflow-auto overscroll-contain rounded-2xl border border-slate-200 bg-white shadow-card [--col:132px] [--time:56px] [scroll-padding-left:var(--time)] [scroll-padding-top:96px] md:[--col:156px] md:[--time:68px] xl:[--col:176px] xl:[--time:76px]"
    >
      <div className="relative" style={{ minWidth: `calc(var(--time) + ${cols.length} * var(--col))` }}>
        <table className="w-full border-separate border-spacing-0" style={{ tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: 'var(--time)' }} />
            {cols.map((c) => (
              <col key={c.court._id} />
            ))}
          </colgroup>
          <thead ref={head}>
            <tr>
              <th scope="col" className="sticky left-0 top-0 z-40 border-b border-r border-slate-200 bg-white px-2 py-3 text-left align-top md:px-3">
                <span className="block text-[11px] font-bold uppercase leading-5 tracking-wider text-slate-400">Time</span>
              </th>
              {cols.map(({ court }, ci) => (
                <th key={court._id} scope="col" data-court-head className={`sticky top-0 z-30 border-b border-slate-200 bg-white px-3 py-3 text-left align-top font-normal ${ci > 0 ? 'border-l' : ''}`}>
                  <CourtHead court={court} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hours.map((h) => {
              const peak = h >= peakStartHour && h < peakEndHour;
              const isNow = isToday && h === day.now.hour;
              return (
                <tr key={h} style={{ height: ROW }}>
                  <th
                    scope="row"
                    aria-current={isNow ? 'time' : undefined}
                    className={`sticky left-0 z-20 border-b border-r border-slate-200 px-2 pt-1.5 text-left align-top md:px-3 ${peak ? 'bg-peak' : 'bg-white'}`}
                  >
                    <span className={`num block text-xs leading-4 ${isNow ? 'font-extrabold text-navy-900' : 'font-semibold text-slate-600'}`}>{hourLabel(h)}</span>
                    {isNow ? (
                      <span className="block text-[11px] font-bold leading-4 text-brand-700">Now</span>
                    ) : (
                      peak && h === peakStartHour && <span className="block text-[11px] font-semibold leading-4 text-[#7a5b00]">Peak</span>
                    )}
                  </th>
                  {cols.map((col, ci) => {
                    const it = col.items.find((x) => x.start === h);
                    if (!it) return null; // covered by a block that began in an earlier row
                    const span = it.end - it.start;
                    const roving = { ci, active: activeFlat?.it.id === it.id };
                    const cell = `border-b border-slate-200 p-0 ${ci > 0 ? 'border-l' : ''}`;
                    if (it.type === 'block') {
                      return (
                        <td key={col.court._id} rowSpan={span} className={`${cell} p-[3px] align-top`}>
                          <Block b={it} court={col.court} roving={roving} onOpen={onOpen} selected={selectedBlockId === it.reservation?._id} />
                        </td>
                      );
                    }
                    if (it.type === 'maint') {
                      return (
                        <td key={col.court._id} rowSpan={span} className={`${cell} align-top`} style={{ background: HATCH }}>
                          <span className="block px-3 pt-2 text-xs font-bold text-slate-600">Maintenance</span>
                        </td>
                      );
                    }
                    if (it.type === 'past') {
                      return (
                        <td key={col.court._id} className={`${cell} bg-slate-50`} style={{ height: ROW }}>
                          <span className="sr-only">Past hour</span>
                        </td>
                      );
                    }
                    const sel = selectedSlot && selectedSlot.court === col.court._id && selectedSlot.date === day.date && selectedSlot.startHour === h;
                    return (
                      <td key={col.court._id} className={cell}>
                        <FreeCell it={it} court={col.court} peak={peak} date={day.date} selected={Boolean(sel)} onFree={onFree} roving={roving} linePos={isToday && h === Math.floor(nowFrac) ? nowFrac - h : null} />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {nowTop !== null && (
          <div aria-hidden="true" data-testid="now-line" className="pointer-events-none absolute inset-x-0 z-[25] h-0" style={{ top: nowTop }}>
            <span className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-navy-900 ring-2 ring-white" style={{ left: 'var(--time)' }} />
            <span className="absolute h-0.5 -translate-y-1/2 bg-navy-900 shadow-[0_0_0_1px_white]" style={{ left: 'var(--time)', right: 0 }} />
          </div>
        )}
      </div>
    </div>
  );
}

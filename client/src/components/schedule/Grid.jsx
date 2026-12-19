// The day grid: courts across, hours down. Bookings are blocks that span their hours, free hours are quiet
// white cells you click to book, a NOW line crosses today, and the court names and times stay put while you scroll.
// It is a real <table> (rowSpan makes the blocks tall), so screen readers can move by court and by hour.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, House, Plus, Sun } from 'lucide-react';
import { hourLabel, peso } from '@/components/ui';
import { ROW, arrowTarget, courtItems, isInteractive, payWord } from '@/lib/schedule';

// Look of a booking, from its payment: a light tint, a coloured left edge, a small white pill naming the state.
// Completed is greyed out; a no-show is grey with the name struck through. One on court right now is solid navy
// (below, PLAY_EDGE), keeping its payment pill.
const TONE = {
  paid: { box: 'bg-brand-50 border-brand-200 border-l-brand-600', pill: 'text-brand-700', dot: 'bg-brand-600', money: 'text-brand-700', name: 'text-navy-900' },
  partial: { box: 'bg-[#fff8e6] border-[#f3d98c] border-l-[#c98a00]', pill: 'text-[#5a3b00]', dot: 'bg-[#c98a00]', money: 'text-[#5a3b00]', name: 'text-navy-900' },
  unpaid: { box: 'bg-[#fdf0ef] border-[#f5c2bf] border-l-[#c2362f]', pill: 'text-[#8a1f19]', dot: 'bg-[#c2362f]', money: 'text-[#8a1f19]', name: 'text-navy-900' },
  done: { box: 'bg-slate-50 border-slate-200 border-l-slate-400', pill: 'text-slate-600', dot: null, money: 'text-slate-600', name: 'text-slate-700' },
  noshow: { box: 'bg-white border-slate-200 border-l-slate-300', pill: 'text-slate-600', dot: 'bg-slate-400', money: 'text-[#8a1f19]', name: 'text-slate-600 line-through decoration-slate-400' },
};
const PILL = { paid: 'Paid', partial: 'Partly paid', unpaid: 'Unpaid', done: 'Completed', noshow: 'No-show' };
const HATCH = 'repeating-linear-gradient(135deg, #e6e9ef 0 7px, #f2f4f8 7px 14px)';

// "4:00 PM", for the free-slot hover.
const clockAt = (h) => `${((h + 11) % 12) + 1}:00 ${h % 24 < 12 ? 'AM' : 'PM'}`;
const range = (b) => `${hourLabel(b.start)}–${hourLabel(b.end)}`.replace(/ (AM|PM)–(\d+) \1$/, '–$2 $1');

// A booking on court right now: solid navy, its left edge coloured by payment, with time left and a thin bar along
// the bottom that fills as it runs. The last 10 minutes turn amber, a cue to get the next players ready.
const PLAY_EDGE = { paid: '#7acf27', partial: '#fbbf24', unpaid: '#f87171' };
const leftText = (min) => (min <= 0 ? 'Ends now' : min < 60 ? `${min} min left` : `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ''} left`);
const leftWords = (min) =>
  min <= 0 ? 'ending now' : min < 60 ? `${min} ${min === 1 ? 'minute' : 'minutes'} left` : `${Math.floor(min / 60)} hour${Math.floor(min / 60) === 1 ? '' : 's'}${min % 60 ? ` ${min % 60} minutes` : ''} left`;

function Block({ b, court, selected, onOpen, roving, nowFrac }) {
  const tone = b.kind === 'done' || b.kind === 'noshow' ? b.kind : b.paymentStatus === 'paid' || b.paymentStatus === 'partial' ? b.paymentStatus : 'unpaid';
  const t = TONE[tone];
  const playing = b.kind === 'inplay';
  // Time left, to the minute (the schedule's clock ticks every 30 seconds).
  const minLeft = playing ? Math.max(Math.round((b.end - nowFrac) * 60), 0) : 0;
  const done = playing ? Math.min(Math.max((nowFrac - b.start) / b.hours, 0), 1) : 0;
  const late = playing && minLeft <= 10;
  // What the money line says: what was paid when nothing is owed, otherwise what is still due.
  const money = b.balance > 0 ? `${peso(b.balance)} due` : b.paid > 0 ? `${peso(b.paid)} paid` : '';
  const label = `${b.customerName}, ${court.name}, ${hourLabel(b.start)} to ${hourLabel(b.end)}, ${playing ? `playing now, ${leftWords(minLeft)}, ` : ''}${
    b.kind === 'done' ? 'completed' : b.kind === 'noshow' ? 'no-show' : payWord(b)
  }${b.balance > 0 ? `, ${peso(b.balance)} due` : ''}. Open details.`;
  const ring = selected ? 'ring-2 ring-brand-600 ring-offset-2' : '';
  const box = playing ? 'border-navy-900 bg-navy-900' : t.box;
  const timer = <b className={`num font-extrabold ${late ? 'text-[#fbbf24]' : 'text-lime-300'}`}>{leftText(minLeft)}</b>;
  return (
    <button
      type="button"
      data-cell
      data-ci={roving.ci}
      data-start={b.start}
      data-kind={b.kind}
      tabIndex={roving.active ? 0 : -1}
      onClick={() => b.reservation && onOpen(b.reservation._id)}
      style={{ height: b.hours * ROW - 7, ...(playing ? { borderLeftColor: PLAY_EDGE[b.paymentStatus] ?? PLAY_EDGE.unpaid } : {}) }}
      className={`@container relative z-[16] flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-l-4 px-2.5 py-1.5 text-left transition-shadow hover:shadow-card ${box} ${ring}`}
    >
      <span className="flex min-w-0 flex-col items-start gap-0.5 @[10.5rem]:flex-row @[10.5rem]:items-center @[10.5rem]:justify-between @[10.5rem]:gap-2">
        <span className={`w-full truncate text-[13px] font-extrabold leading-5 @[10.5rem]:w-auto @[10.5rem]:min-w-0 ${playing ? 'text-white' : t.name}`}>{b.customerName}</span>
        <span aria-hidden="true" className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-white px-2 text-[11px] font-bold leading-none ${t.pill}`}>
          {t.dot ? <span className={`h-1.5 w-1.5 rounded-full ${t.dot}`} /> : <Check size={11} strokeWidth={3} />}
          {PILL[tone]}
        </span>
      </span>
      {/* A one-hour slot in a narrow column has room for the name and pill only; its hour is on the row anyway
          (in play, its bar along the bottom still shows how far it has run). */}
      <span aria-hidden="true" className={`mt-0.5 truncate text-xs leading-4 ${playing ? 'text-white/80' : 'text-slate-600'} ${b.hours === 1 ? 'hidden @[10.5rem]:block' : ''}`}>
        <span className="num">{range(b)}</span>
        {playing && b.hours === 1 ? (
          <>
            {' · '}
            {timer}
          </>
        ) : (
          <span className="hidden @[10.5rem]:inline">{` · ${b.hours} ${b.hours === 1 ? 'hr' : 'hrs'}`}</span>
        )}
      </span>
      {playing && b.hours > 1 && (
        <span aria-hidden="true" className="mt-0.5 truncate text-xs leading-4" data-testid="time-left">
          {timer}
        </span>
      )}
      {b.hours > 1 && money && (
        <span aria-hidden="true" className={`num mt-auto self-end text-[13px] font-extrabold leading-5 ${playing ? 'text-white' : t.money} ${playing ? 'mb-1' : ''}`}>
          {money}
        </span>
      )}
      {playing && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-white/15" data-testid="play-bar">
          <span
            className={`block h-full rounded-r-full transition-[width] duration-700 motion-reduce:transition-none ${late ? 'bg-[#fbbf24]' : 'bg-lime-400'}`}
            style={{ width: `${done * 100}%` }}
          />
        </span>
      )}
      {/* The visible name opens the button's name; the full sentence follows for screen readers. */}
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

function FreeCell({ it, court, peak, selected, onFree, date, roving }) {
  return (
    <button
      type="button"
      data-cell
      data-ci={roving.ci}
      data-start={it.start}
      tabIndex={roving.active ? 0 : -1}
      onClick={() => onFree({ court: court._id, date, startHour: it.start, endHour: it.start + 1 })}
      className={`@container group block w-full p-1 ${selected ? 'bg-brand-50' : peak ? 'bg-peak' : 'bg-white'}`}
      style={{ height: ROW - 1 }}
    >
      <span className="sr-only">{`${court.name}, free at ${hourLabel(it.start)}, ${peso(it.rate)}. Book.`}</span>
      {/* On hover or focus (or while chosen): a dashed green box saying what a click does, the time and the price.
          Touch screens cannot hover, so they get a faint "+" all the time. */}
      <span
        aria-hidden="true"
        className={`relative z-[16] flex h-full w-full items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-dashed text-xs font-bold transition-opacity ${
          selected
            ? 'border-brand-600 bg-brand-50 text-brand-700 opacity-100'
            : 'border-brand-500 bg-brand-50 text-brand-700 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:border-transparent pointer-coarse:bg-transparent pointer-coarse:text-slate-300 pointer-coarse:opacity-100'
        }`}
      >
        <Plus size={15} strokeWidth={2.5} className="shrink-0" />
        <span className="hidden whitespace-nowrap @[8.5rem]:inline pointer-coarse:hidden">
          <span className="hidden @[11rem]:inline">Book </span>
          <span className="num">{clockAt(it.start)}</span>
          <span className="num font-semibold text-slate-600"> · {peso(it.rate)}</span>
        </span>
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
  const nowMinute = Math.min(59, Math.round((nowFrac - Math.floor(nowFrac)) * 60));
  const nowH = Math.floor(nowFrac);
  const nowText = `${((nowH + 11) % 12) + 1}:${String(nowMinute).padStart(2, '0')}`;
  const nowMer = nowH % 24 < 12 ? 'AM' : 'PM';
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
                    className={`sticky left-0 border-b border-r border-slate-200 px-2 pt-1.5 text-left align-top md:px-3 ${isNow && nowTop !== null ? 'z-[21]' : 'z-20'} ${peak ? 'bg-peak' : 'bg-white'}`}
                  >
                    {/* The hour's name steps aside when the time pill would sit on it (the first minutes of the hour). */}
                    <span className={`num block text-xs leading-4 ${isNow ? 'font-extrabold text-navy-900' : 'font-semibold text-slate-600'} ${isNow && nowTop !== null && nowFrac - h < 0.42 ? 'invisible' : ''}`}>
                      {hourLabel(h)}
                    </span>
                    {isNow ? (
                      <span className="sr-only">Now</span>
                    ) : (
                      peak && h === peakStartHour && <span className="block text-[11px] font-semibold leading-4 text-[#7a5b00]">Peak</span>
                    )}
                    {/* NOW: the time in a red pill in the time column, on the same line as the red line across. */}
                    {isNow && nowTop !== null && (
                      <span
                        aria-hidden="true"
                        data-testid="now-pill"
                        className="num absolute left-1 h-5 -translate-y-1/2 whitespace-nowrap rounded-full bg-[#d92d20] px-1.5 text-[10px] font-extrabold leading-5 text-white shadow-[0_2px_6px_rgb(217_45_32/0.35)] md:left-2 md:px-2 md:text-[11px]"
                        style={{ top: (nowFrac - h) * ROW }}
                      >
                        {nowText}
                        <span className="hidden md:inline"> {nowMer}</span>
                      </span>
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
                          <Block b={it} court={col.court} roving={roving} onOpen={onOpen} nowFrac={nowFrac} selected={selectedBlockId === it.reservation?._id} />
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
                        <FreeCell it={it} court={col.court} peak={peak} date={day.date} selected={Boolean(sel)} onFree={onFree} roving={roving} />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {nowTop !== null && (
          // A thin red line across the courts with a dot where it starts. It runs under the bookings (they sit above it)
          // and under the sticky time column, so it never covers a name.
          <div aria-hidden="true" data-testid="now-line" className="pointer-events-none absolute inset-x-0 z-[15] h-0" style={{ top: nowTop }}>
            <span className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#d92d20] ring-[3px] ring-white" style={{ left: 'calc(var(--time) + 6px)' }} />
            <span className="absolute h-0.5 -translate-y-1/2 bg-[#d92d20]" style={{ left: 'var(--time)', right: 0 }} />
          </div>
        )}
      </div>
    </div>
  );
}

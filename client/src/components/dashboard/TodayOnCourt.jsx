// "Today on court": every court's day at a glance.
//   Desktop (1280px and up): a timeline, one row per court, one column per hour, with a NOW line.
//   Tablets and phones: one compact row per court with a bar of 16 small segments and one sentence. Tap a row to
//   see that court's bookings. Rows scale to any number of courts without sideways scrolling.
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Panel, PanelLink, Pill, Skeleton, Meter } from './bits';
import { ErrorState, EmptyState, hourLabel, peso, useMediaQuery } from '@/components/ui';
import { courtSummary, firstName } from '@/lib/dashboard';

// How each kind of booking looks. The words always say the state; the colour only backs them up.
const KIND = {
  paid: { box: 'border-brand-600/40 bg-brand-50 text-brand-800', seg: 'bg-brand-500', word: 'paid' },
  partial: { box: 'border-amber-600/50 bg-amber-50 text-amber-900', seg: 'bg-amber-500', word: 'partly paid' },
  unpaid: { box: 'border-red-600/40 bg-red-50 text-red-800', seg: 'bg-red-500', word: 'unpaid' },
  inplay: { box: 'border-navy-900 bg-navy-900 text-white', seg: 'bg-navy-900', word: 'in play' },
  done: { box: 'border-slate-300 bg-slate-200/80 text-slate-700', seg: 'bg-slate-400/70', word: 'done' },
  noshow: { box: 'border-slate-200 bg-slate-100 text-slate-600', seg: 'bg-slate-300', word: 'no-show' },
};
const kindOf = (b) => KIND[b.kind] ?? KIND.unpaid;

// The same red as the Schedule's NOW marker.
const NOW_RED = '#d92d20';

// Time left on a booking that is on court now, to the minute, the same words as the Schedule.
function timeLeft(b, nowFraction) {
  const min = Math.max(0, Math.round((b.endHour - nowFraction) * 60));
  const text = min <= 0 ? 'Ends now' : min < 60 ? `${min} min left` : `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ''} left`;
  const short = min <= 0 ? 'Ends now' : min < 60 ? `${min}m left` : `${Math.floor(min / 60)}h ${min % 60}m`;
  const done = Math.min(1, Math.max(0, (nowFraction - b.startHour) / b.hours));
  return { min, text, short, done, ending: min <= 10 };
}

// Thin bar along the bottom of a booking that is on court: how much of it has been played. Amber in its last 10 minutes.
const PlayBar = ({ t }) => (
  <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
    <span className={`block h-full transition-[width] duration-500 motion-reduce:transition-none ${t.ending ? 'bg-[#fbbf24]' : 'bg-lime-400'}`} style={{ width: `${t.done * 100}%` }} />
  </span>
);

const blockLabel = (b) =>
  ({
    paid: `${peso(b.totalAmount)} paid`,
    partial: `${peso(b.balance)} due`,
    unpaid: `${peso(b.totalAmount)} unpaid`,
    inplay: 'In play',
    done: `Done · ${peso(b.totalAmount)}`,
    noshow: 'No-show',
  })[b.kind] ?? '';

// A one-hour block is only about 50px wide on a laptop: first name and one word. The full sentence is in the tooltip.
const shortLabel = (b) => ({ paid: 'Paid', partial: 'Due', unpaid: 'Unpaid', inplay: 'In play', done: 'Done', noshow: 'No-show' })[b.kind] ?? '';

const blockSentence = (b, courtName) => `${b.customerName}, ${courtName}, ${hourLabel(b.startHour)} to ${hourLabel(b.endHour)}, ${kindOf(b).word}`;

// Hours already gone today: a plain, very light grey wash. Stripes are kept for maintenance only, so stripes always
// mean "not open for booking".
const PAST_WASH = 'rgb(100 116 139 / .07)';
const HATCH_MAINT = 'repeating-linear-gradient(135deg, rgb(100 116 139 / .22) 0 6px, rgb(100 116 139 / .08) 6px 12px)';

function statusPill(state, t) {
  if (state === 'inplay')
    return (
      <Pill tone="navy" className="num">
        {t ? <span className={t.ending ? 'text-[#fbbf24]' : undefined}>{t.text}</span> : 'In play'}
      </Pill>
    );
  if (state === 'free') return <Pill tone="paid">Free now</Pill>;
  return <Pill>{{ maintenance: 'Maintenance', closed: 'Closed', done: 'Done' }[state]}</Pill>;
}

function Legend({ settings }) {
  const items = [
    ['Paid', 'bg-brand-500'],
    ['Partly paid', 'bg-amber-500'],
    ['Unpaid', 'bg-red-500'],
    ['In play', 'bg-navy-900'],
    ['Done', 'bg-slate-400/70'],
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600" aria-label="Colour key">
      {items.map(([label, cls]) => (
        <li key={label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${cls}`} />
          {label}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-3 w-0.5 rounded" style={{ background: NOW_RED }} />
        Now
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm border border-slate-200" style={{ background: PAST_WASH }} />
        Past
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm border border-slate-300" style={{ backgroundImage: HATCH_MAINT }} />
        Maintenance
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm border border-yellow-200 bg-peak" />
        Peak {hourLabel(settings.peakStartHour)}–{hourLabel(settings.peakEndHour)}
      </li>
    </ul>
  );
}

// ---------- desktop timeline ----------

// A day longer than this many open hours (16 still fits at 1280px, 17 and up is squeezed) cannot fit on a laptop without squeezing: its hour labels
// then show every 2nd hour, each hour keeps a minimum width, and the timeline scrolls sideways if it has to.
const LONG_DAY_HOURS = 16;
const HOUR_MIN_PX = 56; // a one-hour booking is then ~52px wide, the same as on a 12-hour day at 1280px
const NAME_COL = '11rem';

function Timeline({ day, summaries, nowFraction }) {
  const { openHour, closeHour, peakStartHour, peakEndHour } = day.settings;
  const span = closeHour - openHour;
  const long = span > LONG_DAY_HOURS;
  const scroller = useRef(null);
  const centred = useRef(false);
  const at = (h) => ((h - openHour) / span) * 100;
  const nowPct = nowFraction >= openHour && nowFraction < closeHour ? at(nowFraction) : null;
  const rowH = summaries.length > 6 ? 52 : 64;
  const grid = { backgroundImage: 'linear-gradient(to right, #e6eaf1 1px, transparent 1px)', backgroundSize: `${100 / span}% 100%` };
  const hours = Array.from({ length: span }, (_, i) => openHour + i);
  const labelHours = long ? hours.filter((_, i) => i % 2 === 0) : hours;
  const nowH = Math.floor(nowFraction);
  const nowLabel = `${((nowH + 11) % 12) + 1}:${String(Math.round((nowFraction - nowH) * 60)).padStart(2, '0')} ${nowH < 12 ? 'AM' : 'PM'}`;

  // Once, when the timeline first shows and has to scroll: bring NOW into the middle of the visible hours.
  // After that the person is in charge of the scroll position.
  useEffect(() => {
    const el = scroller.current;
    if (centred.current || !el || nowPct === null || el.scrollWidth <= el.clientWidth) return;
    centred.current = true;
    const nameCol = parseFloat(getComputedStyle(document.documentElement).fontSize) * 11; // the 11rem name column, in px
    const x = nameCol + ((el.scrollWidth - nameCol) * nowPct) / 100;
    el.scrollLeft = Math.max(0, x - (el.clientWidth + nameCol) / 2);
  });

  return (
    <div ref={scroller} className={long ? 'overflow-x-auto' : undefined} data-testid="timeline">
      <div className={`relative ${long ? 'pb-2' : ''}`} style={long ? { minWidth: `calc(${NAME_COL} + ${span * HOUR_MIN_PX}px)` } : undefined}>
        {/* Two lanes above the courts: the hours, then the NOW pill alone in a lane of its own (nothing else is ever drawn
            there, so nothing can sit under it), right above the courts so the red line runs straight down from it without
            crossing an hour label. The pill slides with the time and stays inside the track at both ends: it is shifted
            left by the same share of its own width as the time is across the day. Peak hours are named in the key under
            the chart, not up here. */}
        <div className="grid grid-cols-[11rem_1fr]">
          <div className={long ? 'sticky left-0 z-20 bg-white' : undefined} />
          <div className="relative">
            <div className="relative h-6">
              {labelHours.map((h) => (
                <span
                  key={h}
                  className={`num absolute bottom-1 pl-1 text-[11px] font-semibold ${h === nowH && nowPct !== null ? 'text-navy-900' : 'text-slate-600'}`}
                  style={{ left: `${at(h)}%` }}
                >
                  {hourLabel(h)}
                </span>
              ))}
            </div>
            <div className={`relative ${nowPct !== null ? 'h-8' : 'h-2'}`}>
              {nowPct !== null && (
                <span
                  className="num absolute top-1 z-10 inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[11px] font-extrabold text-white"
                  style={{ left: `${nowPct}%`, transform: `translateX(-${nowPct}%)`, background: NOW_RED, boxShadow: '0 2px 6px rgb(217 45 32 / .35)' }}
                  data-testid="now-pill"
                >
                  Now {nowLabel}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="relative">
          {summaries.map((s) => {
            const { court } = s;
            return (
              <div key={court._id} className="grid grid-cols-[11rem_1fr] border-t border-slate-100">
                <div className={`flex min-w-0 flex-col justify-center py-2 pr-3 ${long ? 'sticky left-0 z-20 bg-white' : ''}`}>
                  <div className="truncate text-sm font-bold">{court.name}</div>
                  <div className="truncate text-xs capitalize text-slate-600">
                    {court.status !== 'active' ? 'Maintenance' : `${court.type} · ${s.bookedHours} ${s.bookedHours === 1 ? 'hr' : 'hrs'} · ${s.utilization}%`}
                  </div>
                  {court.status === 'active' && <Meter className="mt-1 h-1" value={s.bookedHours} max={span} label={`${court.name} utilization today`} text={`${s.utilization} percent of open hours booked`} />}
                </div>
                <div className="relative" style={{ height: rowH }}>
                  <div aria-hidden="true" className="absolute inset-y-0 bg-peak" style={{ left: `${at(peakStartHour)}%`, width: `${at(peakEndHour) - at(peakStartHour)}%` }} />
                  <div aria-hidden="true" className="absolute inset-0" style={grid} />
                  {nowPct !== null && <div aria-hidden="true" className="absolute inset-y-0 left-0" style={{ width: `${nowPct}%`, background: PAST_WASH }} />}
                  {court.status !== 'active' && (
                    <div className="absolute inset-0 flex items-center px-3 text-xs font-semibold text-slate-600" style={{ backgroundImage: HATCH_MAINT }}>
                      Maintenance, not open for booking
                    </div>
                  )}
                  {s.blocks.map((b) => {
                    const k = kindOf(b);
                    const style = { left: `${at(b.startHour)}%`, width: `calc(${(b.hours / span) * 100}% - 4px)`, top: 5, bottom: 5, marginLeft: 2 };
                    // A one-hour block on a laptop is only about 50px wide: tighter padding and smaller words there (container query),
                    // so the second line fits instead of being cut ("Unpaid", "35m").
                    const cls = `@container absolute z-[3] flex min-w-0 flex-col justify-center overflow-hidden rounded-lg border px-1 text-left leading-tight ${b.hours === 1 ? '' : 'px-1.5'} ${k.box}`;
                    const t = b.kind === 'inplay' ? timeLeft(b, nowFraction) : null;
                    const body = (
                      <>
                        <span className="truncate text-[11px] font-bold @[4.5rem]:text-xs">{b.hours === 1 ? firstName(b.customerName) : b.customerName}</span>
                        {t ? (
                          <span className={`num truncate text-[10px] font-bold @[4.5rem]:text-[11px] ${t.ending ? 'text-[#fbbf24]' : 'text-lime-400'}`}>
                            {b.hours === 1 ? (
                              <>
                                <span className="@[4.5rem]:hidden">{t.min}m</span>
                                <span className="hidden @[4.5rem]:inline">{t.short}</span>
                              </>
                            ) : (
                              t.text
                            )}
                          </span>
                        ) : (
                          <span className="truncate text-[10px] font-medium @[4.5rem]:text-[11px]">{b.hours === 1 ? shortLabel(b) : blockLabel(b)}</span>
                        )}
                        {t && <PlayBar t={t} />}
                      </>
                    );
                    const sentence = `${blockSentence(b, court.name)}${t ? `, ${t.min} minutes left` : ''}`;
                    return b.reservationId ? (
                      <Link key={b.id} to={`/reservations/${b.reservationId}`} className={`${cls} hover:brightness-95`} style={style} title={sentence}>
                        {body}
                        {/* The visible words stay the start of the link's name; the rest is for screen readers. */}
                        <span className="sr-only">. {sentence}</span>
                      </Link>
                    ) : (
                      <div key={b.id} className={cls} style={style}>
                        {body}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {/* NOW: a thin red line from the pill down through the courts, under the bookings, with a dot at the foot. */}
          {nowPct !== null && (
            <div
              aria-hidden="true"
              data-testid="now-line"
              className="pointer-events-none absolute -top-1 bottom-0 z-[2] w-0.5 -translate-x-1/2"
              style={{ left: `calc(11rem + (100% - 11rem) * ${nowPct / 100})`, background: NOW_RED }}
            >
              <span className="absolute -bottom-1 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full ring-2 ring-white" style={{ background: NOW_RED }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- tablet and phone rows ----------

// One small tile per open hour. Empty hours already gone today are a shade darker than empty hours still to come
// (the same "past" wash as the desktop timeline); only maintenance is striped.
function segments(s, day, nowFraction) {
  const { openHour, closeHour } = day.settings;
  return Array.from({ length: closeHour - openHour }, (_, i) => {
    const h = openHour + i;
    const b = s.blocks.find((x) => x.startHour <= h && h < x.endHour);
    if (b) return { h, cls: kindOf(b).seg };
    if (s.court.status !== 'active') return { h, cls: 'bg-slate-300/70' };
    return { h, cls: nowFraction != null && h + 1 <= nowFraction ? 'bg-slate-200/80' : 'bg-slate-100' };
  });
}

function CourtRow({ s, day, nowFraction }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { court } = s;
  const { openHour, closeHour } = day.settings;
  const nowPct = nowFraction >= openHour && nowFraction < closeHour ? ((nowFraction - openHour) / (closeHour - openHour)) * 100 : null;
  const next = s.next;
  const sentence = {
    inplay: () => (
      <>
        <b className="font-semibold text-navy-900">{s.current.customerName}</b> until {hourLabel(s.current.endHour)}
        {next && ` · Next: ${firstName(next.customerName)} ${hourLabel(next.startHour)}`}
      </>
    ),
    free: () => (
      <>
        {s.freeUntil === closeHour ? (openHour === 0 && closeHour === 24 ? 'Free for the rest of the day' : 'Free until closing') : `Free until ${hourLabel(s.freeUntil)}`}
        {next && ` · Next: ${next.customerName}`}
      </>
    ),
    done: () => `${s.current.customerName} · done${next ? ` · Next: ${firstName(next.customerName)} ${hourLabel(next.startHour)}` : ''}`,
    closed: () => (nowFraction < openHour ? `Opens at ${hourLabel(openHour)}${next ? ` · First: ${firstName(next.customerName)} ${hourLabel(next.startHour)}` : ''}` : 'Closed for today'),
    maintenance: () => 'Not open for booking',
  }[s.state]();
  const aria =
    s.blocks.length === 0
      ? `${court.name}: no bookings today`
      : `${court.name}: ${s.blocks.map((b) => `${hourLabel(b.startHour)} to ${hourLabel(b.endHour)} ${b.customerName}, ${kindOf(b).word}`).join('; ')}`;

  return (
    <li className="border-t border-slate-100" data-testid="court-row">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={panelId} className="block w-full rounded-lg py-3 text-left">
        <span className="flex items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="text-base font-bold">{court.name}</span>
            <span className="ml-2 text-xs capitalize text-slate-600">
              {court.type}
              {s.utilization !== null && ` · ${s.utilization}%`}
            </span>
          </span>
          {statusPill(s.state, s.state === 'inplay' && s.current ? timeLeft(s.current, nowFraction) : null)}
        </span>
        <span className="mt-1 block truncate text-sm text-slate-600">{sentence}</span>
        <span role="img" aria-label={aria} className="relative mt-2 block h-3">
          <span className="flex h-full gap-[2px]" aria-hidden="true">
            {segments(s, day, nowFraction).map((g) => (
              <span key={g.h} className={`h-full flex-1 rounded-[3px] ${g.cls}`} style={g.cls.includes('300/70') ? { backgroundImage: HATCH_MAINT } : undefined} />
            ))}
          </span>
          {nowPct !== null && <span aria-hidden="true" className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded ring-2 ring-white" style={{ left: `${nowPct}%`, background: NOW_RED }} />}
        </span>
      </button>
      {open && (
        <ul id={panelId} className="mb-3 rounded-xl bg-slate-50 p-1">
          {s.blocks.length === 0 && <li className="px-3 py-2 text-sm text-slate-600">No bookings today.</li>}
          {s.blocks.map((b) => {
            const line = (
              <span className="flex min-h-11 items-center justify-between gap-3 px-3 text-sm">
                <span className="min-w-0 truncate">
                  <span className="num font-semibold">
                    {hourLabel(b.startHour)}–{hourLabel(b.endHour)}
                  </span>{' '}
                  {b.customerName}
                </span>
                <span className="shrink-0 text-xs font-semibold text-slate-600">{blockLabel(b)}</span>
              </span>
            );
            return <li key={b.id}>{b.reservationId ? <Link to={`/reservations/${b.reservationId}`} className="block rounded-lg hover:bg-white">{line}</Link> : line}</li>;
          })}
        </ul>
      )}
    </li>
  );
}

// ---------- the panel ----------

export default function TodayOnCourt({ query, nowMinute }) {
  const wide = useMediaQuery('(min-width: 1280px)');
  const tablet = useMediaQuery('(min-width: 768px)');
  const [all, setAll] = useState(false);
  const day = query.data;
  const title = 'Today on court';

  if (query.error && !day) {
    return (
      <Panel id="today-court" title={title} testId="today-court">
        <ErrorState error={query.error} />
      </Panel>
    );
  }
  if (!day) {
    return (
      <Panel id="today-court" title={title} testId="today-court">
        <Skeleton className="h-64" />
      </Panel>
    );
  }
  if (day.courts.length === 0) {
    return (
      <Panel id="today-court" title={title} testId="today-court">
        <EmptyState>
          No courts yet. <Link to="/courts" className="font-semibold text-brand-700 hover:underline">Add your first court</Link> to see the day here.
        </EmptyState>
      </Panel>
    );
  }

  const nowFraction = day.now.hour + nowMinute / 60;
  const summaries = day.courts.map((c) => courtSummary(c, day));
  const cap = tablet ? 10 : 6;
  const inPlay = summaries.filter((s) => s.state === 'inplay').length;
  const free = summaries.filter((s) => s.state === 'free');
  const freeText = free.length === 0 ? null : `${free.slice(0, 3).map((s) => s.court.name).join(', ')}${free.length > 3 ? ` and ${free.length - 3} more` : ''}`;

  return (
    <Panel
      id="today-court"
      title={title}
      testId="today-court"
      badge={inPlay > 0 ? <Pill tone="navy">{inPlay} {inPlay === 1 ? 'court' : 'courts'} in play</Pill> : <span className="text-sm text-slate-600">Nothing in play right now</span>}
      action={<PanelLink to="/schedule">Open schedule →</PanelLink>}
    >
      {wide ? (
        <Timeline day={day} summaries={summaries} nowFraction={nowFraction} />
      ) : (
        <>
          <ul className="md:grid md:grid-cols-2 md:gap-x-8" data-testid="court-rows">
            {(all ? summaries : summaries.slice(0, cap)).map((s) => (
              <CourtRow key={s.court._id} s={s} day={day} nowFraction={nowFraction} />
            ))}
          </ul>
          {summaries.length > cap && (
            <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="mt-1 flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-200 text-sm font-semibold text-brand-700 hover:bg-slate-50">
              {all ? 'Show fewer courts' : `Show all ${summaries.length} courts`}
            </button>
          )}
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-slate-100 pt-3">
        <Legend settings={day.settings} />
        {freeText && <p className="text-sm text-slate-600">Free right now: <b className="font-semibold text-navy-900">{freeText}</b></p>}
      </div>
    </Panel>
  );
}

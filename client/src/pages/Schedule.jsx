// Schedule: one row per hour, one column per court. Click a free hour to book it, a booked block to see details.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { get } from '@/api/client';
import BookingDrawer from '@/components/BookingDrawer';
import ReservationPanel from '@/components/ReservationPanel';
import { errorText, useToast } from '@/components/Toast';
import { Button, EmptyState, ErrorState, Loading, PageHeader, hourLabel, peso } from '@/components/ui';
import { addDays, formatDate, isValidDate } from '@/lib/dates';

// Colours follow the approved mockup: fill, left accent, text.
const PAY = {
  paid: { label: 'Paid', fill: '#DDEFE3', accent: '#1F8A4C', text: '#14301F' },
  partial: { label: 'Partial', fill: '#FFF1CC', accent: '#C98A00', text: '#4A3200' },
  unpaid: { label: 'Unpaid', fill: '#FBE0DC', accent: '#C8412F', text: '#5A150C' },
  done: { label: 'Completed', fill: '#D3DED0', accent: '#6F8F7B', text: '#22312A' },
  noShow: { label: 'No-show', fill: '#D3DED0', accent: '#6F8F7B', text: '#22312A' },
};
const HATCH = 'repeating-linear-gradient(135deg,#E1E5DD 0 8px,#EFF2EC 8px 16px)';
const NOW_LINE = '2px solid #1F5C3F';

const swatch = (style, label) => (
  <span className="inline-flex items-center gap-2 text-xs text-slate-600" key={label}>
    <span className="h-3.5 w-3.5 rounded-sm border border-slate-300" style={style} />
    {label}
  </span>
);

// On phones the key is hidden until the "Key" button (next to the date) is tapped; from tablets up it is always shown.
function Legend({ settings, open }) {
  return (
    <div className={open ? 'mb-3' : 'sm:mb-3'}>
      <div className={`${open ? 'flex' : 'hidden'} flex-wrap items-center gap-x-6 gap-y-2 sm:flex`}>
      {swatch({ background: '#FFFFFF' }, 'Free (click to book)')}
      {swatch({ background: PAY.paid.fill, borderColor: PAY.paid.accent }, 'Paid')}
      {swatch({ background: PAY.partial.fill, borderColor: PAY.partial.accent }, 'Partial')}
      {swatch({ background: PAY.unpaid.fill, borderColor: PAY.unpaid.accent }, 'Unpaid')}
      {swatch({ background: PAY.done.fill, borderColor: PAY.done.accent }, 'Completed')}
      {swatch({ background: '#ECEFE8' }, 'Past')}
      {swatch({ background: HATCH }, 'Maintenance')}
      {swatch({ background: '#FFF3CF' }, `Peak hours (${hourLabel(settings.peakStartHour)}–${hourLabel(settings.peakEndHour)})`)}
      </div>
    </div>
  );
}

function Cell({ cell, court, day, isNowRow, isSelected, onFree, onOpen, firstHour }) {
  const base = { padding: 0, borderLeft: '1px solid #E1E6DC', borderBottom: '1px solid #E1E6DC' };
  if (isNowRow) base.borderTop = NOW_LINE;
  const btn = 'flex h-[54px] w-full min-w-0 flex-col justify-center overflow-hidden px-2 text-left sm:px-3';

  if (cell.state === 'booked') {
    const r = cell.reservation;
    const style = r?.status === 'completed' ? PAY.done : r?.status === 'no_show' ? PAY.noShow : (PAY[r?.paymentStatus] ?? PAY.unpaid);
    const first = r && cell.hour === r.startHour;
    const last = r && cell.hour === r.endHour - 1;
    return (
      <td style={{ ...base, background: style.fill, borderLeft: `4px solid ${style.accent}`, borderBottom: last ? '1px solid #E1E6DC' : `1px solid ${style.fill}` }}>
        <button
          type="button"
          className={btn}
          style={{ color: style.text }}
          onClick={() => r && onOpen(r._id)}
          aria-label={`${r?.customerName ?? 'Booked'}, ${hourLabel(cell.hour)}, ${style.label}, open details`}
        >
          {first ? (
            <>
              <span className="truncate text-[13px] font-semibold leading-4 sm:text-sm">{r.customerName}</span>
              <span className="truncate text-[11px] leading-[14px] sm:text-xs">
                {hourLabel(r.startHour)}–{hourLabel(r.endHour)}
              </span>
              <span className="truncate text-[11px] leading-[14px] sm:text-xs">
                {peso(r.totalAmount)} · {style.label}
              </span>
            </>
          ) : (
            <span className="text-xs">{r?.status === 'completed' ? 'Completed' : r?.status === 'no_show' ? 'No-show' : 'Reserved'}</span>
          )}
        </button>
      </td>
    );
  }

  if (cell.state === 'maintenance') {
    return (
      <td style={{ ...base, background: HATCH }}>
        <div className="flex h-[54px] items-center px-2 text-xs font-semibold text-slate-600 sm:px-3 sm:text-sm">
          {cell.hour === firstHour ? 'Maintenance' : ''}
        </div>
      </td>
    );
  }

  if (cell.state === 'past') {
    return (
      <td style={{ ...base, background: '#ECEFE8' }}>
        <div className="h-[54px]" aria-label="Past hour" />
      </td>
    );
  }

  const peak = cell.hour >= day.settings.peakStartHour && cell.hour < day.settings.peakEndHour;
  return (
    <td
      style={{
        ...base,
        background: isSelected ? '#F3F8D8' : peak ? '#FFFDF4' : '#FFFFFF',
        boxShadow: isSelected ? 'inset 0 0 0 2px #1F5C3F' : undefined,
      }}
    >
      <button
        type="button"
        className={`${btn} text-xs text-slate-500 hover:bg-brand-50`}
        onClick={() => onFree({ court: court._id, date: day.date, startHour: cell.hour, endHour: cell.hour + 1 })}
        aria-label={`${court.name}, free at ${hourLabel(cell.hour)}, book`}
      >
        {peso(cell.rate)}
      </button>
    </td>
  );
}

export default function Schedule() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('date');
  const date = requested && isValidDate(requested) ? requested : undefined; // undefined = today in Manila

  const [drawer, setDrawer] = useState(null); // { key, initial }
  const [openId, setOpenId] = useState(null);
  const [showKey, setShowKey] = useState(false);
  const toast = useToast();
  const scroller = useRef(null);
  const [firstVisible, setFirstVisible] = useState(0); // index of the left-most court showing in the grid

  const { data: day, isLoading, error } = useQuery({
    queryKey: ['schedule', date ?? 'today'],
    queryFn: () => get('/schedule', { date }),
    refetchInterval: 60_000, // keeps the NOW line and past hours current
  });

  const shownDate = day?.date ?? date;
  const go = (d) => setParams(d ? { date: d } : {}, { replace: true });

  const openDrawer = (initial) => {
    setDrawer({ key: Date.now(), initial });
  };

  const walkIn = useMutation({
    mutationFn: () => get('/availability/walk-in'),
    onSuccess: (w) =>
      openDrawer({ customer: w.customer, court: w.court._id, date: w.date, startHour: w.startHour, endHour: w.endHour }),
    onError: (err) => toast.error(errorText(err)),
  });

  // The dashboard's "+ New reservation" links here with ?book=1: open the drawer once, then drop the flag.
  const wantsBooking = params.get('book');
  useEffect(() => {
    if (!wantsBooking || !day) return;
    openDrawer({ date: day.now.date });
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('book');
        return next;
      },
      { replace: true },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsBooking, day]);

  // The court columns are as wide as the screen allows, so with many courts the grid scrolls sideways. These keep
  // the court chips in step with the scroll position and jump to a court when one is tapped.
  const updateFirstVisible = useCallback(() => {
    const box = scroller.current;
    if (!box) return;
    const edge = box.getBoundingClientRect().left + (box.querySelector('[data-time-head]')?.offsetWidth ?? 0);
    const heads = [...box.querySelectorAll('[data-court-head]')];
    const i = heads.findIndex((h) => h.getBoundingClientRect().right > edge + 8);
    setFirstVisible(Math.max(i, 0));
  }, []);
  const jumpToCourt = (i) => {
    const box = scroller.current;
    const head = box?.querySelectorAll('[data-court-head]')[i];
    if (!head) return;
    const edge = box.getBoundingClientRect().left + box.clientLeft + (box.querySelector('[data-time-head]')?.offsetWidth ?? 0);
    box.scrollTo({ left: box.scrollLeft + head.getBoundingClientRect().left - edge, behavior: 'smooth' });
  };

  const isToday = day && day.date === day.now.date;
  const dayKey = day?.date;
  const courtCount = day?.courts.length ?? 0;
  // Opening on today: bring the current hour into view instead of making someone scroll for it.
  useEffect(() => {
    const box = scroller.current;
    if (!box || !isToday) return;
    const row = box.querySelector('[data-now-row]');
    const headH = box.querySelector('thead')?.offsetHeight ?? 0;
    if (row) box.scrollTop = Math.max(row.offsetTop - headH - 54, 0);
    updateFirstVisible();
    // only when the day changes, not on every minute refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey, courtCount]);
  const hours = day?.courts[0]?.hours.map((c) => c.hour) ?? [];
  const firstHour = hours[0];

  return (
    // The page fills the screen: controls on top, the grid takes the rest and scrolls inside itself, so the
    // court names and times stay visible. min-h keeps it usable on a phone held sideways (the page scrolls then).
    <div className="flex h-[calc(100dvh-5.5rem)] min-h-[32rem] flex-col sm:h-[calc(100dvh-6.5rem)] xl:h-[calc(100dvh-4rem)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="hidden text-2xl font-semibold sm:block">Schedule</h1>
        <div className="flex w-full gap-2 sm:w-auto">
          <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => walkIn.mutate()} disabled={walkIn.isPending}>
            {walkIn.isPending ? 'Finding a court…' : 'Walk-in'}
          </Button>
          <Button className="flex-1 sm:flex-none" onClick={() => openDrawer({ date: day?.now.date })} disabled={!day}>
            + New reservation
          </Button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => shownDate && go(addDays(shownDate, -1))} aria-label="Previous day" disabled={!shownDate}>
          ←
        </Button>
        <div className="min-w-0 flex-1 text-center text-base font-semibold sm:min-w-[170px] sm:flex-none" data-testid="shown-date">
          {shownDate ? formatDate(shownDate) : ''}
        </div>
        <Button variant="secondary" onClick={() => shownDate && go(addDays(shownDate, 1))} aria-label="Next day" disabled={!shownDate}>
          →
        </Button>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <input
            type="date"
            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none pointer-coarse:min-h-11 pointer-coarse:text-base focus:border-brand-500 focus:ring-2 focus:ring-brand-100 sm:flex-none"
            aria-label="Pick a date"
            value={shownDate ?? ''}
            onChange={(e) => e.target.value && go(e.target.value)}
          />
          <Button variant="ghost" onClick={() => go(null)} disabled={isToday}>
            Today
          </Button>
          <Button variant="ghost" className="sm:hidden" onClick={() => setShowKey((o) => !o)} aria-expanded={showKey}>
            Key
          </Button>
        </div>
        {day && <span className="ml-auto hidden text-sm text-slate-500 md:inline">{day.settings.venueName}</span>}
      </div>

      {isLoading && <Loading />}
      {error && <ErrorState error={error} />}

      {day && day.courts.length === 0 && <EmptyState>No courts yet. An admin can add courts on the Courts page.</EmptyState>}

      {day && day.courts.length > 0 && (
        <>
          <Legend settings={day.settings} open={showKey} />
          {day.courts.length > 3 && (
            <nav className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1" aria-label="Jump to a court" data-testid="court-chips">
              {day.courts.map((c, i) => (
                <button
                  key={c._id}
                  type="button"
                  onClick={() => jumpToCourt(i)}
                  aria-current={firstVisible === i ? 'true' : undefined}
                  className={`h-9 shrink-0 rounded-full border px-3 text-sm font-medium pointer-coarse:h-11 ${
                    firstVisible === i ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </nav>
          )}
          {/* One scroll box for both directions, so the court names and the times stay put while the grid moves. */}
          <div
            ref={scroller}
            onScroll={updateFirstVisible}
            tabIndex={0}
            role="region"
            aria-label="Court schedule. Scrolls sideways and up and down."
            data-testid="schedule-scroller"
            className="min-h-0 flex-1 overflow-auto overscroll-contain rounded-lg border border-slate-200 bg-white [--col:124px] [--time:64px] sm:[--col:150px] sm:[--time:96px] lg:[--col:176px] lg:[--time:112px]"
          >
            <table
              className="w-full"
              style={{ tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0, minWidth: `calc(var(--time) + ${day.courts.length} * var(--col))` }}
            >
              <colgroup>
                <col style={{ width: 'var(--time)' }} />
                {day.courts.map((c) => (
                  <col key={c._id} style={{ width: 'var(--col)' }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th data-time-head className="sticky left-0 top-0 z-30 border-b border-slate-200 bg-[#F4F6F1] px-2 py-2 text-left text-[11px] font-semibold uppercase text-slate-500 sm:px-3 sm:text-xs">
                    Time
                  </th>
                  {day.courts.map((c) => (
                    <th key={c._id} data-court-head scope="col" className="sticky top-0 z-20 border-b border-l border-slate-200 bg-[#F4F6F1] px-2 py-2 text-left sm:px-3">
                      <div className="truncate text-sm font-semibold text-[#14201A] sm:text-[15px]">{c.name}</div>
                      <div className="truncate text-[11px] font-normal text-slate-500 sm:text-xs">
                        <span className="capitalize">{c.type}</span>
                        <span className="hidden sm:inline">
                          {' '}
                          · {peso(c.offPeakRate)} off-peak · {peso(c.peakRate)} peak
                        </span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {hours.map((h) => {
                  const peak = h >= day.settings.peakStartHour && h < day.settings.peakEndHour;
                  const isNowRow = isToday && h === day.now.hour;
                  return (
                    <tr key={h} style={{ height: 55 }} {...(isNowRow ? { 'data-now-row': true } : {})}>
                      <th
                        scope="row"
                        className="sticky left-0 z-10 px-2 py-1 text-left text-[13px] font-semibold text-[#14201A] sm:px-3"
                        style={{
                          background: peak ? '#FFF3CF' : '#F4F6F1',
                          borderBottom: '1px solid #E1E6DC',
                          borderTop: isNowRow ? NOW_LINE : undefined,
                        }}
                      >
                        {hourLabel(h)}
                        {isNowRow && (
                          <span className="mt-0.5 block w-fit rounded-full bg-[#123524] px-2 text-[11px] font-semibold text-white">NOW</span>
                        )}
                        {!isNowRow && peak && h === day.settings.peakStartHour && (
                          <span className="block text-[11px] font-semibold tracking-wide text-[#6B4600]">PEAK</span>
                        )}
                      </th>
                      {day.courts.map((c) => {
                        const cell = c.hours.find((x) => x.hour === h);
                        const sel = drawer?.initial.court === c._id && drawer?.initial.date === day.date && drawer?.initial.startHour === h;
                        return (
                          <Cell
                            key={c._id}
                            cell={cell}
                            court={c}
                            day={day}
                            isNowRow={isNowRow}
                            isSelected={Boolean(sel)}
                            firstHour={firstHour}
                            onFree={openDrawer}
                            onOpen={setOpenId}
                          />
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {drawer && day && (
        <BookingDrawer
          key={drawer.key}
          initial={drawer.initial}
          courts={day.courts}
          today={day.now.date}
          onClose={() => setDrawer(null)}
          onBooked={(r) => {
            setDrawer(null);
            go(r.date === day.now.date ? null : r.date);
            toast.success(`Booked ${r.reservationCode}.`);
          }}
        />
      )}
      {openId && <ReservationPanel id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

// Schedule: one row per hour, one column per court. Click a free hour to book it, a booked block to see details.
import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { get } from '@/api/client';
import BookingDrawer from '@/components/BookingDrawer';
import ReservationPanel from '@/components/ReservationPanel';
import { Button, EmptyState, PageHeader, hourLabel, peso } from '@/components/ui';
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

function Legend({ settings }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
      {swatch({ background: '#FFFFFF' }, 'Free (click to book)')}
      {swatch({ background: PAY.paid.fill, borderColor: PAY.paid.accent }, 'Paid')}
      {swatch({ background: PAY.partial.fill, borderColor: PAY.partial.accent }, 'Partial')}
      {swatch({ background: PAY.unpaid.fill, borderColor: PAY.unpaid.accent }, 'Unpaid')}
      {swatch({ background: PAY.done.fill, borderColor: PAY.done.accent }, 'Completed')}
      {swatch({ background: '#ECEFE8' }, 'Past')}
      {swatch({ background: HATCH }, 'Maintenance')}
      {swatch({ background: '#FFF3CF' }, `Peak hours (${hourLabel(settings.peakStartHour)}–${hourLabel(settings.peakEndHour)})`)}
    </div>
  );
}

function Cell({ cell, court, day, isNowRow, isSelected, onFree, onOpen, firstHour }) {
  const base = { padding: 0, borderLeft: '1px solid #E1E6DC', borderBottom: '1px solid #E1E6DC' };
  if (isNowRow) base.borderTop = NOW_LINE;
  const btn = 'flex h-[54px] w-full flex-col justify-center px-3 text-left';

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
              <span className="text-sm font-semibold">{r.customerName}</span>
              <span className="text-xs">
                {hourLabel(r.startHour)}–{hourLabel(r.endHour)} · {peso(r.totalAmount)} · {style.label}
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
        <div className="flex h-[54px] items-center px-3 text-sm font-semibold text-slate-600">
          {cell.hour === firstHour ? 'Under maintenance' : ''}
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
  const [notice, setNotice] = useState(null); // { tone, text }

  const { data: day, isLoading, error } = useQuery({
    queryKey: ['schedule', date ?? 'today'],
    queryFn: () => get('/schedule', { date }),
    refetchInterval: 60_000, // keeps the NOW line and past hours current
  });

  const shownDate = day?.date ?? date;
  const go = (d) => setParams(d ? { date: d } : {}, { replace: true });

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const openDrawer = (initial) => {
    setNotice(null);
    setDrawer({ key: Date.now(), initial });
  };

  const walkIn = useMutation({
    mutationFn: () => get('/availability/walk-in'),
    onSuccess: (w) =>
      openDrawer({ customer: w.customer, court: w.court._id, date: w.date, startHour: w.startHour, endHour: w.endHour }),
    onError: (err) => setNotice({ tone: 'error', text: err.message }),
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

  const isToday = day && day.date === day.now.date;
  const hours = day?.courts[0]?.hours.map((c) => c.hour) ?? [];
  const firstHour = hours[0];

  return (
    <div>
      <PageHeader
        title="Schedule"
        action={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => walkIn.mutate()} disabled={walkIn.isPending}>
              {walkIn.isPending ? 'Finding a court…' : 'Walk-in'}
            </Button>
            <Button onClick={() => openDrawer({ date: day?.now.date })} disabled={!day}>
              + New reservation
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => shownDate && go(addDays(shownDate, -1))} aria-label="Previous day" disabled={!shownDate}>
          ←
        </Button>
        <div className="min-w-[170px] text-center text-base font-semibold" data-testid="shown-date">
          {shownDate ? formatDate(shownDate) : ''}
        </div>
        <Button variant="secondary" onClick={() => shownDate && go(addDays(shownDate, 1))} aria-label="Next day" disabled={!shownDate}>
          →
        </Button>
        <input
          type="date"
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          aria-label="Pick a date"
          value={shownDate ?? ''}
          onChange={(e) => e.target.value && go(e.target.value)}
        />
        <Button variant="ghost" onClick={() => go(null)} disabled={isToday}>
          Today
        </Button>
        {day && <span className="ml-auto text-sm text-slate-500">{day.settings.venueName}</span>}
      </div>

      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`mb-4 rounded-md p-3 text-sm ${notice.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-800'}`}
        >
          {notice.text}
        </p>
      )}

      {isLoading && <p className="text-sm text-slate-500">Loading…</p>}
      {error && <p className="text-sm text-red-600">{error.message}</p>}

      {day && day.courts.length === 0 && <EmptyState>No courts yet. An admin can add courts on the Courts page.</EmptyState>}

      {day && day.courts.length > 0 && (
        <>
          <Legend settings={day.settings} />
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse" style={{ tableLayout: 'fixed', minWidth: 120 + day.courts.length * 220 }}>
              <colgroup>
                <col style={{ width: 120 }} />
                {day.courts.map((c) => (
                  <col key={c._id} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th className="border-b border-slate-200 bg-[#F4F6F1] px-3 py-3 text-left text-xs font-semibold uppercase text-slate-500">Time</th>
                  {day.courts.map((c) => (
                    <th key={c._id} scope="col" className="border-b border-l border-slate-200 bg-[#F4F6F1] px-3 py-3 text-left">
                      <div className="text-[15px] font-semibold text-[#14201A]">{c.name}</div>
                      <div className="text-xs font-normal text-slate-500">
                        <span className="capitalize">{c.type}</span> · {peso(c.offPeakRate)} off-peak · {peso(c.peakRate)} peak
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
                    <tr key={h} style={{ height: 55 }}>
                      <th
                        scope="row"
                        className="px-3 py-1 text-left text-[13px] font-semibold text-[#14201A]"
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
            setNotice({ tone: 'ok', text: `Booked ${r.reservationCode}.` });
          }}
        />
      )}
      {openId && <ReservationPanel id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

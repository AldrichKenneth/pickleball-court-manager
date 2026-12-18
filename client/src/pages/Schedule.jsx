// Schedule: the day at a glance. Courts across, hours down, bookings as blocks. Click a free hour to book it,
// a booking to see it. Phones get a day strip, court chips and a bottom sheet; wide screens dock the details beside the grid.
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { get } from '@/api/client';
import BookingDrawer from '@/components/BookingDrawer';
import ReservationPanel from '@/components/ReservationPanel';
import CourtChips from '@/components/schedule/CourtChips';
import DateBar from '@/components/schedule/DateBar';
import { NewReservationButton, WalkInButton } from '@/components/QuickActions';
import Grid from '@/components/schedule/Grid';
import Legend from '@/components/schedule/Legend';
import { useNow, manilaClock } from '@/components/shell/hooks';
import { errorText, useToast } from '@/components/Toast';
import { EmptyState, ErrorState, Loading } from '@/components/ui';
import { isValidDate, manilaToday } from '@/lib/dates';
import { bookingCount, freeNow } from '@/lib/schedule';

export default function Schedule() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('date');
  const date = requested && isValidDate(requested) ? requested : undefined; // undefined = today in Manila
  const courtParam = params.get('court') ?? '';

  const [drawer, setDrawer] = useState(null); // { key, initial }
  const [openId, setOpenId] = useState(null);
  const toast = useToast();
  const nowTick = useNow(30_000);
  const clock = manilaClock(nowTick);
  // The real date in Manila, kept live: a screen left open past midnight rolls over to the new day by itself.
  const liveToday = manilaToday(nowTick);

  const { data: day, isLoading, error } = useQuery({
    queryKey: ['schedule', date ?? 'today', date ? null : liveToday],
    queryFn: () => get('/schedule', { date }),
    refetchInterval: 60_000, // keeps the NOW line and past hours current
  });

  const shownDate = day?.date ?? date;
  const isToday = Boolean(day && day.date === liveToday);
  const setParam = (key, value) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const go = (d) => setParam('date', d);
  const pickDay = (d) => go(d === liveToday ? null : d);

  // A court that no longer exists (deleted, or an old link) simply means "all courts".
  const chosen = day?.courts.find((c) => c._id === courtParam);
  const shownCourts = useMemo(() => (chosen ? [chosen] : (day?.courts ?? [])), [chosen, day]);

  const openDrawer = (initial) => {
    setOpenId(null);
    setDrawer({ key: Date.now(), initial });
  };
  const openReservation = (id) => {
    setDrawer(null);
    setOpenId(id);
  };

  const walkIn = useMutation({
    mutationFn: () => get('/availability/walk-in'),
    onSuccess: (w) => openDrawer({ customer: w.customer, court: w.court._id, date: w.date, startHour: w.startHour, endHour: w.endHour }),
    onError: (err) => toast.error(errorText(err)),
  });

  // The dashboard's "+ New reservation" and the phone's "New" tab link here with ?book=1: open the form once, then drop the flag.
  const wantsBooking = params.get('book');
  useEffect(() => {
    if (!wantsBooking || !day) return;
    openDrawer({ date: liveToday });
    setParam('book', null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsBooking, day]);

  // The dashboard's Walk-in button links here with ?walkin=1: find the court once, then drop the flag.
  const wantsWalkIn = params.get('walkin');
  useEffect(() => {
    if (!wantsWalkIn || !day) return;
    setParam('walkin', null);
    walkIn.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsWalkIn, day]);

  const nowFrac = day ? day.now.hour + (clock.hour === day.now.hour ? clock.minute / 60 : 0) : 0;
  const free = freeNow(day);
  const bookings = day ? bookingCount(day) : 0;
  const hasHours = Boolean(day?.courts[0]?.hours.length);

  return (
    // The page fills the screen: controls on top, the grid takes the rest and scrolls inside itself, so the court names
    // and times stay visible. min-h keeps it usable on a phone held sideways (the page scrolls then).
    <div className="page-fill flex flex-col">
      <header className="mb-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-navy-900 md:text-[34px] [@media(max-height:32rem)]:sr-only">Schedule</h1>
            {day && (
              <p className="mt-0.5 flex items-center gap-2 text-sm text-slate-600 [@media(max-height:32rem)]:hidden" data-testid="schedule-context">
                {isToday && free ? (
                  <>
                    <span aria-hidden="true" className="h-2 w-2 rounded-full bg-lime-400 ring-1 ring-brand-700" />
                    {free.free} of {free.total} courts free now
                  </>
                ) : (
                  <>
                    {bookings} {bookings === 1 ? 'booking' : 'bookings'}
                  </>
                )}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <WalkInButton pending={walkIn.isPending} onClick={() => walkIn.mutate()} />
            <div className="hidden md:block">
              <NewReservationButton onClick={() => openDrawer({ date: liveToday })} disabled={!day} />
            </div>
          </div>
        </div>

        {shownDate && (
          <div className="[@media(max-height:32rem)]:hidden">
            <DateBar date={shownDate} today={liveToday} onPick={pickDay} />
          </div>
        )}
        {day && day.courts.length > 1 && (
          <div className="[@media(max-height:32rem)]:hidden">
            <CourtChips courts={day.courts} value={chosen?._id ?? ''} onChange={(id) => setParam('court', id)} />
          </div>
        )}
      </header>

      {isLoading && <Loading rows={6} label="Loading the schedule…" />}
      {error && <ErrorState error={error} />}
      {day && day.courts.length === 0 && <EmptyState>No courts yet. An admin can add courts on the Courts page.</EmptyState>}
      {day && day.courts.length > 0 && !hasHours && <EmptyState>The venue has no opening hours set. An admin can set them in Settings.</EmptyState>}

      <div className="flex min-h-0 flex-1 gap-4">
        {day && day.courts.length > 0 && hasHours && (
          <div className="flex min-w-0 flex-1 flex-col">
            <Grid
              day={day}
              courts={shownCourts}
              nowFrac={nowFrac}
              selectedBlockId={openId}
              selectedSlot={drawer?.initial}
              onOpen={openReservation}
              onFree={openDrawer}
            />
            <Legend settings={day.settings} />
          </div>
        )}
        {drawer && day && (
          <BookingDrawer
            key={drawer.key}
            initial={drawer.initial}
            courts={day.courts}
            today={liveToday}
            onClose={() => setDrawer(null)}
            onBooked={(r) => {
              setDrawer(null);
              go(r.date === liveToday ? null : r.date);
              toast.success(`Booked ${r.reservationCode}.`);
            }}
          />
        )}
        {openId && <ReservationPanel id={openId} onClose={() => setOpenId(null)} />}
      </div>
    </div>
  );
}

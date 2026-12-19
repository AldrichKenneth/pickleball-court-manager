// Schedule: the day at a glance. Courts across, hours down, bookings as blocks. Click a free hour to book it,
// a booking to see it. Phones get a day strip, court chips and a bottom sheet; wide screens dock the details beside the grid.
import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { get } from '@/api/client';
import BookingDrawer from '@/components/BookingDrawer';
import ReservationPanel from '@/components/ReservationPanel';
import CourtChips from '@/components/schedule/CourtChips';
import TodayLine from '@/components/TodayLine';
import DateBar from '@/components/schedule/DateBar';
import { NewReservationButton, WalkInButton } from '@/components/QuickActions';
import Grid from '@/components/schedule/Grid';
import Legend from '@/components/schedule/Legend';
import ShareAvailability from '@/components/schedule/ShareAvailability';
import { useNow, manilaClock } from '@/components/shell/hooks';
import { errorText, useToast } from '@/components/Toast';
import { Button, EmptyState, ErrorState, Loading } from '@/components/ui';
import { ImageDown } from 'lucide-react';
import { isValidDate, manilaToday } from '@/lib/dates';
import { bookingCount, freeNow, weekOf } from '@/lib/schedule';
import { addDays } from '@/lib/dates';

const shortDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

export default function Schedule() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('date');
  const date = requested && isValidDate(requested) ? requested : undefined; // undefined = today in Manila
  const courtParam = params.get('court') ?? '';

  const [drawer, setDrawer] = useState(null); // { key, initial }
  const [openId, setOpenId] = useState(null);
  const [sharing, setSharing] = useState(false); // the Share availability window
  const toast = useToast();
  const nowTick = useNow(30_000);
  const clock = manilaClock(nowTick);
  // The real date in Manila, kept live: a screen left open past midnight rolls over to the new day by itself.
  const liveToday = manilaToday(nowTick);

  // Same key shape everywhere, so a prefetched day is the one the page then reads.
  const keyFor = (d) => (d && d !== liveToday ? ['schedule', d, null] : ['schedule', 'today', liveToday]);
  const qc = useQueryClient();
  const {
    data: day,
    isLoading,
    isPlaceholderData,
    error,
  } = useQuery({
    queryKey: keyFor(date),
    queryFn: () => get('/schedule', { date }),
    refetchInterval: 60_000, // keeps the NOW line and past hours current
    // Moving to a day not loaded yet keeps the current grid on screen (dimmed) until the new one arrives, instead of
    // tearing the grid down to a loading skeleton and building it again: that flash was the "glitch" on a first click.
    placeholderData: keepPreviousData,
  });

  // Load the rest of the shown week, and the days either side, in the background so tapping them is instant.
  const shownDate = date ?? liveToday;
  useEffect(() => {
    if (!day || isPlaceholderData) return;
    const near = new Set([...weekOf(shownDate), addDays(shownDate, -1), addDays(shownDate, 1)]);
    near.delete(shownDate);
    near.forEach((d) =>
      qc.prefetchQuery({ queryKey: keyFor(d), queryFn: () => get('/schedule', d === liveToday ? {} : { date: d }), staleTime: 30_000 }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownDate, liveToday, Boolean(day), isPlaceholderData]);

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
        {/* Title and buttons on one row; the date, time and status under the title (under both on a phone). */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 md:items-end">
          <div className="contents">
            <h1 className="col-start-1 row-start-1 text-[28px] font-extrabold leading-tight tracking-tight text-navy-900 md:text-[34px] [@media(max-height:32rem)]:sr-only">Schedule</h1>
            {/* Today's date, the time now and whether the venue is open, as on the Dashboard; then the day's state. */}
            <TodayLine className="col-span-2 row-start-2 md:col-span-1 md:-mt-1 [@media(max-height:32rem)]:hidden">
              {day && (
                <span data-testid="schedule-context">
                  {isToday && free
                    ? `${free.free} of ${free.total} courts free now`
                    : `${bookings} ${bookings === 1 ? 'booking' : 'bookings'} on ${shortDay(shownDate)}`}
                </span>
              )}
            </TodayLine>
          </div>
          <div className="col-start-2 row-start-1 flex shrink-0 items-center gap-2 md:row-span-2 md:self-end">
            {/* A picture of the day's open slots to send to whoever asks. Just the icon on phones (its name is still read out). */}
            <Button variant="secondary" size="lg" icon={ImageDown} onClick={() => setSharing(true)} disabled={!day} className="max-md:w-12 max-md:px-0" data-testid="share-availability-button">
              <span className="sr-only md:not-sr-only">Share availability</span>
            </Button>
            <WalkInButton pending={walkIn.isPending} onClick={() => walkIn.mutate()} />
            <div className="hidden md:block">
              <NewReservationButton onClick={() => openDrawer({ date: liveToday })} disabled={!day} />
            </div>
          </div>
        </div>

        <div className="[@media(max-height:32rem)]:hidden">
          <DateBar date={shownDate} today={liveToday} onPick={pickDay}>
            {day && day.courts.length > 1 && <CourtChips courts={day.courts} value={chosen?._id ?? ''} onChange={(id) => setParam('court', id)} />}
          </DateBar>
        </div>
      </header>

      {isLoading && <Loading rows={6} label="Loading the schedule…" />}
      {error && <ErrorState error={error} />}
      {day && day.courts.length === 0 && <EmptyState>No courts yet. An admin can add courts on the Courts page.</EmptyState>}
      {day && day.courts.length > 0 && !hasHours && <EmptyState>The venue has no opening hours set. An admin can set them in Settings.</EmptyState>}

      <div className="flex min-h-0 flex-1 gap-4">
        {day && day.courts.length > 0 && hasHours && (
          <div
            className={`flex min-w-0 flex-1 flex-col transition-opacity duration-150 ${isPlaceholderData ? 'pointer-events-none opacity-60' : ''}`}
            aria-busy={isPlaceholderData || undefined}
          >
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
        {sharing && <ShareAvailability date={shownDate} today={liveToday} nowHour={clock.hour} onClose={() => setSharing(false)} />}
      </div>
    </div>
  );
}

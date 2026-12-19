// Dashboard: today at a glance. A greeting, four numbers, every court's day, what needs attention, what is next
// and the revenue trend. Phones get a dark summary card and the lists first; desktops get a row of cards.
import { Suspense } from 'react';
import { useNavigate } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { useAuth } from '@/context/AuthContext';
import { ErrorState, useMediaQuery } from '@/components/ui';
import { NewReservationButton, WalkInButton } from '@/components/QuickActions';
import { manilaClock, useNow, useVenueStatus } from '@/components/shell/hooks';
import { BookingsCard, CollectedCard, MonthCard, PhoneHero, UnpaidCard } from '@/components/dashboard/Stats';
import TodayOnCourt from '@/components/dashboard/TodayOnCourt';
import TodayLine from '@/components/TodayLine';
import { NeedsAttention, UpNext } from '@/components/dashboard/Lists';
import { Skeleton } from '@/components/dashboard/bits';
import { lazyPage } from '@/lib/lazyPage';
import { manilaToday } from '@/lib/dates';
import { firstName, greeting, pctChange, previousMonthRange, rangeLabel, sum } from '@/lib/dashboard';

// The revenue chart brings the charting library with it (the biggest part of the app), so it loads after the rest of
// the dashboard has appeared. Its placeholder keeps the same place in the layout, so nothing jumps when it arrives.
const RevenuePanel = lazyPage(() => import('@/components/dashboard/RevenuePanel'));
const RevenueSlot = ({ className, ...props }) => (
  <Suspense fallback={<Skeleton className={`h-72 ${className ?? ''}`} />}>
    <RevenuePanel className={className} {...props} />
  </Suspense>
);

const clock12 = (ms) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' }).format(new Date(ms));

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const now = useNow();
  const clock = manilaClock(now);
  const today = manilaToday();
  const venue = useVenueStatus();
  const phone = !useMediaQuery('(min-width: 768px)');
  const monthFrom = `${today.slice(0, 7)}-01`;
  const prev = previousMonthRange(today);

  const live = { placeholderData: keepPreviousData, refetchInterval: 60_000 };
  const summary = useQuery({ queryKey: ['dashboard-summary', today], queryFn: () => get('/dashboard/summary', { date: today }), ...live });
  const day = useQuery({ queryKey: ['schedule', today, 'dashboard'], queryFn: () => get('/schedule', { date: today }), ...live });
  const util = useQuery({ queryKey: ['utilization', today, today], queryFn: () => get('/reports/utilization', { from: today, to: today }), ...live });
  const month = useQuery({ queryKey: ['revenue', monthFrom, today, 'day'], queryFn: () => get('/reports/revenue', { from: monthFrom, to: today, groupBy: 'day' }), ...live });
  const lastMonth = useQuery({ queryKey: ['revenue', prev.from, prev.to, 'day'], queryFn: () => get('/reports/revenue', { from: prev.from, to: prev.to, groupBy: 'day' }), placeholderData: keepPreviousData, staleTime: 10 * 60_000 });

  const s = summary.data;
  const nowHour = day.data?.now.hour ?? clock.hour;
  // The server's hour is refreshed every 60s but the device's minute is live. Right after a new hour the two disagree,
  // so the minute only counts while the device is still in the server's hour (the same guard as the Schedule).
  const nowMinute = clock.hour === nowHour ? clock.minute : 0;
  const courtsInPlay = day.data ? day.data.courts.filter((c) => c.hours.some((h) => h.hour === nowHour && h.reservation?.status === 'reserved' && h.state === 'booked')).length : 0;
  const change = month.data && lastMonth.data ? pctChange(sum(month.data.series), lastMonth.data.total) : null;
  const previousLabel = rangeLabel(prev.from, prev.to);
  // Still to collect on today's games (not the cash received today, which can be for other days).
  const pendingToday = s ? s.reservations.reduce((sum, r) => sum + (r.balance ?? 0), 0) : 0;
  const hasAttention = (s?.needsPayment.length ?? 0) > 0;

  const updated = summary.dataUpdatedAt ? clock12(summary.dataUpdatedAt) : null;
  const refresh = () => Promise.all([summary.refetch(), day.refetch(), util.refetch(), month.refetch()]);

  const attention = <NeedsAttention s={s} today={today} nowHour={nowHour} nowMinute={nowMinute} />;
  const upNext = <UpNext s={s} settings={venue} nowHour={nowHour} />;

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-[28px] font-extrabold leading-tight tracking-tight sm:text-[34px]">
            {greeting(clock.hour)}, {firstName(user?.name)}
          </h1>
          <TodayLine className="mt-1.5" />
          <p className="text-xs text-slate-600" role="status">
            {summary.isError && s ? `Could not refresh. Showing the numbers from ${updated}.` : updated ? `Updated ${updated}` : ''}
            {updated && (
              <button type="button" onClick={refresh} className="ml-2 inline-flex min-h-8 items-center font-semibold text-brand-700 hover:underline pointer-coarse:min-h-11">
                Refresh
              </button>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <WalkInButton onClick={() => navigate('/schedule?walkin=1')} />
          <div className="hidden md:block">
            <NewReservationButton onClick={() => navigate('/schedule?book=1')} />
          </div>
        </div>
      </div>

      {summary.error && !s && <ErrorState error={summary.error} />}

      {phone ? (
        <>
          <PhoneHero s={s} util={util.data} courtsInPlay={courtsInPlay} courtsTotal={day.data?.courts.length ?? 0} />
          {hasAttention && attention}
          <div className="grid grid-cols-2 gap-3">
            <MonthCard s={s} daily={month.data?.series} change={change} previousLabel={previousLabel} />
            <UnpaidCard s={s} />
          </div>
          <TodayOnCourt query={day} nowMinute={nowMinute} />
          {upNext}
          <RevenueSlot today={today} pendingToday={pendingToday} />
          {!hasAttention && attention}
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <BookingsCard s={s} util={util.data} />
            <CollectedCard s={s} />
            <MonthCard s={s} daily={month.data?.series} change={change} previousLabel={previousLabel} />
            <UnpaidCard s={s} />
          </div>
          <TodayOnCourt query={day} nowMinute={nowMinute} />
          <div className="grid gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3">
            <RevenueSlot today={today} pendingToday={pendingToday} className="md:col-span-2 xl:col-span-1" />
            {attention}
            {upNext}
          </div>
        </>
      )}
    </div>
  );
}

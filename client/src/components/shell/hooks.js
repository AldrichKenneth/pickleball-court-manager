import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import { manilaToday } from '@/lib/dates';

// The current time, refreshed every so often so clocks and "open now" stay right without a page reload.
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

// A clock that ticks on every whole second (each tick is scheduled for the start of the next second, so it never
// drifts, skips or shows the same second twice). For the top bar's clock only: everything else is fine with useNow.
export function useSecondTick() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t;
    const tick = () => {
      setNow(new Date());
      t = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    t = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    return () => clearTimeout(t);
  }, []);
  return now;
}

const manilaFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short', month: 'short', day: 'numeric' });
// { hour: 14, minute: 40, second: 5, label: "Fri, Dec 18 · 2:40 PM", labelSeconds: "Fri, Dec 18 · 2:40:05 PM" }
// in the venue's time zone, whatever the device's zone is.
export function manilaClock(now) {
  const p = Object.fromEntries(manilaFmt.formatToParts(now).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) % 24;
  const minute = Number(p.minute);
  const second = Number(p.second);
  const day = `${p.weekday}, ${p.month} ${p.day}`;
  const h12 = ((hour + 11) % 12) + 1;
  const mer = hour < 12 ? 'AM' : 'PM';
  return { hour, minute, second, label: `${day} · ${h12}:${p.minute} ${mer}`, labelSeconds: `${day} · ${h12}:${p.minute}:${p.second} ${mer}` };
}

// Opening hours from Settings (every signed-in person may read them) and whether the venue is open right now.
export function useVenueStatus() {
  const now = useNow();
  const { data } = useQuery({ queryKey: ['settings'], queryFn: () => get('/settings'), staleTime: 5 * 60_000 });
  if (!data) return null;
  const { hour } = manilaClock(now);
  return { ...data, open: hour >= data.openHour && hour < data.closeHour };
}

// How many bookings are on today (the badge beside Schedule). Shares its cache with the dashboard.
export function useTodayCount() {
  const today = manilaToday();
  const { data } = useQuery({
    queryKey: ['dashboard-summary', today],
    queryFn: () => get('/dashboard/summary', { date: today }),
    refetchInterval: 60_000,
  });
  return data?.reservationsToday?.count ?? null;
}

// The Unpaid and Refunds reports in one query, shared by the Reports screen and the badges in the navigation.
export function useUnpaidReport() {
  const today = manilaToday();
  return { today, ...useQuery({ queryKey: ['unpaid', today], queryFn: () => get('/reports/unpaid', { date: today }), retry: false, refetchInterval: 60_000 }) };
}

// Things waiting on you: unpaid bookings plus refunds still to hand back (the amber badge beside Reports).
export function useAttentionCount() {
  const { data } = useUnpaidReport();
  return data ? (data.count ?? 0) + (data.refundsDue?.count ?? 0) : 0;
}

export const badgeText = (n) => (n > 99 ? '99+' : String(n));

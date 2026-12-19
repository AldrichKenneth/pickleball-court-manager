// Times the screens that read the most data, through the real API (login, cookie, validation, database), so the
// numbers are what a person at the front desk would wait. Used by `npm run seed:load`.
import { performance } from 'node:perf_hooks';
import { createApp } from '../app.js';
import { addDays } from '../lib/dates.js';

// under 300 ms feels instant, under 1 second is fine, above that a person notices the wait.
export function verdictFor(ms) {
  if (ms < 300) return 'fast';
  if (ms < 1000) return 'ok';
  return 'SLOW';
}

export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

// The screens to time. `today`, `customerId`, `days` (how far back the data goes) and `reservations` (how many exist) come from the loaded data.
export function screensToTime({ today, customerId, days, reservations }) {
  const yearAgo = addDays(today, -364); // the longest range a by-day report accepts is 366 days
  const monthAgo = addDays(today, -29);
  const everything = addDays(today, -days);
  const middlePage = Math.max(1, Math.floor(reservations / 40)); // halfway through the list, where paging is slowest
  const rows = [
    ['Dashboard', `/api/dashboard/summary`],
    ['Schedule (today)', `/api/schedule?date=${today}`],
    ['Reservations, newest 20', `/api/reservations?page=1&limit=20`],
    ['Reservations, a page from the middle', `/api/reservations?page=${middlePage}&limit=20`],
    ['Reservations, search by name', `/api/reservations?search=santos&limit=20`],
    ['Reservations, one month', `/api/reservations?from=${monthAgo}&to=${today}&limit=100`],
    ['Customers, first 20', `/api/customers?limit=20`],
    ['Customers, search "maria"', `/api/customers?search=maria&limit=20`],
    ['Busiest customer, booking history', `/api/customers/${customerId}/reservations?page=1&limit=20`],
    ['Revenue report, a year by month', `/api/reports/revenue?from=${yearAgo}&to=${today}&groupBy=month`],
    ['Revenue report, a year by day', `/api/reports/revenue?from=${yearAgo}&to=${today}&groupBy=day`],
    ['Utilization report, a year', `/api/reports/utilization?from=${yearAgo}&to=${today}`],
    ['Unpaid and refunds report', `/api/reports/unpaid`],
    ['CSV export, one month', `/api/reservations/export?from=${monthAgo}&to=${today}`],
    ['CSV export, everything (refused above 10,000 rows)', `/api/reservations/export?from=${everything}&to=${today}`],
  ];
  return rows.map(([label, path]) => ({ label, path }));
}

// Starts the real app on a free local port, logs in, times each screen 3 times (the middle time is reported), and stops.
export async function timeScreens({ username, password, screens, repeats = 3 }) {
  const server = await new Promise((resolve, reject) => {
    const s = createApp().listen(0, '127.0.0.1', () => resolve(s));
    s.on('error', reject);
  });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (!login.ok) throw new Error(`Could not log in as "${username}" (HTTP ${login.status}).`);
    const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

    const results = [];
    for (const { label, path } of screens) {
      const times = [];
      let status = 0;
      let bytes = 0;
      for (let i = 0; i < repeats; i += 1) {
        const started = performance.now();
        const res = await fetch(`${base}${path}`, { headers: { cookie } });
        const body = await res.arrayBuffer();
        times.push(performance.now() - started);
        status = res.status;
        bytes = body.byteLength;
      }
      results.push({ label, status, bytes, ms: Math.round(median(times)) });
    }
    return results;
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
}

export function formatTimings(results) {
  const width = Math.max(...results.map((r) => r.label.length));
  return results
    .map((r) => {
      const note = r.status === 200 ? verdictFor(r.ms) : `HTTP ${r.status}`;
      const size = r.bytes >= 1024 ? `${Math.round(r.bytes / 1024)} KB` : `${r.bytes} B`;
      return `  ${r.label.padEnd(width)}  ${String(r.ms).padStart(5)} ms  ${size.padStart(8)}  ${note}`;
    })
    .join('\n');
}

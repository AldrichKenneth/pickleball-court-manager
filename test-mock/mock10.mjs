// Stand-in API for Day 3 UI tests. Real pure rules from the server, in-memory data, fixed clock (Dec 15 2026, 3:25 PM Manila).
import http from 'node:http';
const S = '/home/claude/pickleball-manager/server/src';
const { buildDay, availabilityForCourt, pickWalkInCourt } = await import(`${S}/services/scheduleService.js`);
const { validateBookingWindow, formatCode, nextNumber } = await import(`${S}/services/bookingService.js`);
const { assertCanChangeStatus, assertCanAddPayment, buildAddOns, withDerived } = await import(`${S}/services/reservationService.js`);
const { ratesForRange } = await import(`${S}/lib/pricing.js`);
const { summarizeMoney, paymentStatusFor } = await import(`${S}/lib/payments.js`);
const { hourLabel } = await import(`${S}/lib/dates.js`);
const { fillSeries, utilizationRows, unpaidTotals, defaultRange, assertRange } = await import(`${S}/services/reportService.js`);
const { addDays } = await import(`${S}/lib/dates.js`);
const { toCsv, sendCsv: _s, csvFilename } = await import(`${S}/lib/csv.js`);
const X = await import(`${S}/lib/exportRows.js`);
const { planDemoWeek } = await import(`${S}/scripts/demoData.js`);

let NOW = new Date('2026-12-15T07:25:00Z');
const manilaDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(NOW);
const admin = { _id: 'a1', name: 'Boss', username: 'boss', role: 'admin' };
const settings = { venueName: 'The Pickle Yard', venueAddress: '[Venue address]', contactNumber: '[Contact number]', facebookPage: '[Facebook page]', bookingLink: '[Booking link]', openHour: 6, closeHour: 22, peakStartHour: 17, peakEndHour: 22 };
const NC = Number(process.env.COURTS || 3);
const courts = Array.from({ length: NC }, (_, i) => ({ _id: 'c' + (i + 1), name: 'Court ' + (i + 1), type: i % 3 === 2 ? 'indoor' : 'outdoor', status: NC === 3 && i === 2 ? 'maintenance' : (i === 5 ? 'maintenance' : 'active'), offPeakRate: 300, peakRate: 450 }));
let customers = [
  { _id: 'u1', fullName: 'Anna Lim', contactNumber: '09171112222', email: '', notes: '', isActive: true },
  { _id: 'u2', fullName: 'Mark Reyes', contactNumber: '09173334444', email: '', notes: 'regular', isActive: true },
  { _id: 'u3', fullName: 'Maria Santos', contactNumber: '09175556666', email: '', notes: '', isActive: true },
];
const walkIn = { _id: 'w1', fullName: 'Walk-in guest', contactNumber: 'N/A', email: '', notes: '', isActive: true };
let addons = [];
let nextId = 100;
const id = (p) => p + nextId++;
let reservations = [], slots = [];
const deletions = [];
const cust = (i) => [...customers, walkIn].find((c) => c._id === i);

function add(court, date, a, b, customer, paid = 0, status = 'reserved', addOnReq = [], paidAt = NOW.toISOString(), method = 'cash') {
  const court_ = courts.find((c) => c._id === court);
  const rates = ratesForRange(court_, settings, a, b);
  const catalog = addons;
  const addOns = buildAddOns({ catalog, requested: addOnReq });
  const n = nextNumber(reservations.filter((r) => r.date === date).map((r) => r.reservationCode).sort().pop());
  const r = { _id: id('r'), reservationCode: formatCode(date, n), customer, court, date, startHour: a, endHour: b, hours: b - a, status, payments: paid ? [{ _id: id('p'), amount: paid, method, referenceNo: '', paidAt, receivedBy: { _id: 'u1', name: 'Boss' } }] : [], addOns: addOns.map((x) => ({ _id: id('a'), ...x, item: String(x.item) })), notes: '' };
  const slotTotal = rates.reduce((s, x) => s + x.rate, 0);
  Object.assign(r, summarizeMoney({ slotTotal, addOns: r.addOns, payments: r.payments }));
  reservations.push(r);
  rates.forEach((x) => slots.push({ _id: id('s'), court, date, hour: x.hour, rate: x.rate, reservation: r._id, isActive: status !== 'cancelled' }));
  return r;
}
const slotTotal = (rid) => slots.filter((s) => s.reservation === rid).reduce((s, x) => s + x.rate, 0);
const recompute = (r) => Object.assign(r, summarizeMoney({ slotTotal: slotTotal(r._id), addOns: r.addOns, payments: r.payments }));
const full = (r) => ({ ...withDerived(r, NOW), customer: cust(r.customer), court: courts.find((c) => c._id === r.court), slots: slots.filter((s) => s.reservation === r._id).sort((a, b) => a.hour - b.hour) });
const row = (r) => ({ ...withDerived(r, NOW), customer: cust(r.customer), court: courts.find((c) => c._id === r.court) });

addons = [{ _id: 'ad1', name: 'Paddle rental', unitPrice: 100, isActive: true }, { _id: 'ad2', name: 'Ball rental', unitPrice: 50, isActive: true }];
add('c1', '2026-12-15', 6, 8, 'u2', 600, 'completed');         // 001
add('c1', '2026-12-15', 18, 20, 'u1', 0);                      // 002 unpaid, future today
add('c2', '2026-12-15', 16, 17, 'u3', 150);                    // 003 partial, starts later today
add('c2', '2026-12-15', 20, 22, 'u2', 900);                    // 004 paid
add('c1', '2026-12-15', 8, 9, 'u1', 0);                        // 005 started, unpaid (to complete / no-show)
add('c2', '2026-12-14', 9, 10, 'u3', 300, 'completed');        // 001 (dec14)


// ---- extra history for the dashboard and reports (paid times are real instants; the Manila day is what counts)
add('c1', '2026-12-09', 17, 19, 'u1', 900, 'completed', [], '2026-12-09T10:00:00Z');
add('c2', '2026-12-10', 18, 19, 'u2', 450, 'completed', [], '2026-12-10T11:00:00Z', 'gcash');
add('c1', '2026-12-11', 6, 8, 'u3', 600, 'completed', [], '2026-12-10T17:30:00Z'); // 1:30 AM Dec 11 in Manila
add('c1', '2026-12-12', 17, 20, 'u2', 1350, 'completed', [], '2026-12-12T09:00:00Z');
add('c2', '2026-12-13', 17, 18, 'u1', 100, 'completed', [], '2026-12-13T10:00:00Z');  // owes 350, overdue
add('c1', '2026-12-14', 18, 20, 'u3', 900, 'completed', [], '2026-12-14T12:00:00Z', 'gcash');
const cx = add('c2', '2026-12-15', 20, 21, 'u1', 200, 'reserved', [], '2026-12-15T03:00:00Z');
cx.status = 'cancelled'; slots.filter((s) => s.reservation === cx._id).forEach((s) => (s.isActive = false)); // refund due 200
add('c1', '2026-11-20', 9, 10, 'u2', 300, 'completed', [], '2026-11-20T02:00:00Z');
add('c1', '2026-11-28', 18, 20, 'u1', 900, 'completed', [], '2026-11-28T12:00:00Z');

// ---- replace the hand-made history with the real demo week (so the UI is tried on realistic data)
reservations = []; slots = [];
{
  const plan = planDemoWeek({ now: NOW, courts, customers, addons, settings });
  for (const p of plan) {
    const r = { _id: id('r'), reservationCode: p.reservationCode, customer: p.customer._id, court: p.court._id, date: p.date, startHour: p.startHour, endHour: p.endHour, hours: p.hours, status: p.status, payments: p.payments.map((x) => ({ _id: id('p'), receivedBy: { _id: 'u1', name: 'Boss' }, ...x, paidAt: x.paidAt.toISOString(), voidedAt: x.voidedAt?.toISOString() })), addOns: p.addOns.map((a) => ({ _id: id('a'), ...a, item: String(a.item) })), notes: p.notes, cancelReason: p.cancelReason };
    Object.assign(r, summarizeMoney({ slotTotal: p.slots.reduce((s, x) => s + x.rate, 0), addOns: r.addOns, payments: r.payments }));
    reservations.push(r);
    p.slots.forEach((x) => slots.push({ _id: id('s'), court: p.court._id, date: p.date, hour: x.hour, rate: x.rate, reservation: r._id, isActive: p.status !== 'cancelled' }));
  }
}
let users = [
  { _id: 'a1', name: 'Boss', username: 'boss', role: 'admin', isActive: true, createdAt: '2026-12-01T01:00:00Z' },
  { _id: 'a2', name: 'Ana Cruz', username: 'ana.cruz', role: 'staff', isActive: true, createdAt: '2026-12-05T01:00:00Z' },
  { _id: 'a3', name: 'Old Timer', username: 'oldtimer', role: 'staff', isActive: false, createdAt: '2026-11-05T01:00:00Z' },
];
globalThis.pwLog = [];

const day = (date) => buildDay({ date, settings, courts, slots: slots.filter((s) => s.date === date && s.isActive), reservations: reservations.filter((r) => r.date === date).map((r) => ({ ...r, customer: { fullName: cust(r.customer).fullName } })), nowDate: NOW });

const manilaDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date(iso));
function collected(from, to, groupBy = 'day') {
  const totals = new Map(); const byMethod = { cash: 0, gcash: 0, other: 0 };
  for (const r of reservations) for (const pay of r.payments) {
    if (pay.voidedAt) continue; const d = manilaDay(pay.paidAt); if (d < from || d > to) continue;
    const key = groupBy === 'month' ? d.slice(0, 7) : d; const cur = totals.get(key) || { total: 0, count: 0 };
    totals.set(key, { total: cur.total + pay.amount, count: cur.count + 1 }); byMethod[pay.method] = (byMethod[pay.method] || 0) + pay.amount;
  }
  return { totals, byMethod, total: [...totals.values()].reduce((s, x) => s + x.total, 0) };
}
const unpaidList = (date) => reservations.filter((r) => r.status !== 'cancelled' && ['unpaid', 'partial'].includes(r.paymentStatus)).sort((a, b) => (a.date === b.date ? a.startHour - b.startHour : a.date < b.date ? -1 : 1)).map((r) => ({ ...r, balance: r.totalAmount - r.amountPaid }));
const send = (res, code, body, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...h }); res.end(JSON.stringify(body)); };
const err = (res, code, message, errors = []) => send(res, code, { message, errors });
const guard = (res, fn) => { try { return fn(); } catch (e) { return err(res, e.status || 500, e.message); } };

http.createServer((req, res) => {
  let raw = ''; req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : {};
    const url = new URL(req.url, 'http://x'); const p = url.pathname; const q = url.searchParams; let m;
    if (p === '/api/auth/login') return send(res, 200, { user: admin }, { 'Set-Cookie': 'pb_token=boss; HttpOnly; Path=/' });
    if (!/pb_token=boss/.test(req.headers.cookie || '')) return err(res, 401, 'Please log in.');
    if (p === '/api/auth/me') return send(res, 200, { user: { ...admin, role: globalThis.role || 'admin' } });
    if (p === '/api/settings') { if (req.method === 'PUT') Object.assign(settings, body); return send(res, 200, settings); }
    if (p === '/__now') { NOW = new Date(q.get('iso')); return send(res, 200, {}); }
    if (p === '/__role') { globalThis.role = q.get('r'); return send(res, 200, {}); }

    if (p === '/api/auth/password') { globalThis.pwLog.push(body); return body.currentPassword === 'x' ? send(res, 200, { message: 'Password changed.' }) : err(res, 400, 'Current password is incorrect.'); }
    if (p === '/api/users' && req.method === 'GET') return send(res, 200, { items: [...users].sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name)) });
    if (p === '/api/users' && req.method === 'POST') {
      const errs = []; if (!body.name) errs.push({ path: 'body.name', message: 'Enter a name.' }); if (!body.username || body.username.length < 3) errs.push({ path: 'body.username', message: 'At least 3 characters.' }); if (!body.password || body.password.length < 8) errs.push({ path: 'body.password', message: 'Use at least 8 characters.' });
      if (errs.length) return err(res, 400, 'Please fix the highlighted fields.', errs);
      if (users.some((u) => u.username === body.username)) return err(res, 409, 'That username is already in use.');
      const u = { _id: id('usr'), name: body.name, username: body.username, role: body.role || 'staff', isActive: true, createdAt: NOW.toISOString() }; users.push(u); return send(res, 201, u);
    }
    if ((m = /^\/api\/users\/(\w+)\/(password|status)$/.exec(p))) { const u = users.find((x) => x._id === m[1]); if (!u) return err(res, 404, 'User not found.'); if (m[2] === 'password') { globalThis.lastReset = { id: u._id, ...body }; return send(res, 200, { message: `Password changed for ${u.name}.` }); } if (u._id === 'a1' && !body.isActive) return err(res, 400, 'You cannot deactivate your own account.'); u.isActive = body.isActive; return send(res, 200, u); }
    if ((m = /^\/api\/users\/(\w+)$/.exec(p)) && req.method === 'PUT') { const u = users.find((x) => x._id === m[1]); if (!u) return err(res, 404, 'User not found.'); Object.assign(u, body); return send(res, 200, u); }
    if (/\/export$/.test(p)) {
      globalThis.exportCalls = (globalThis.exportCalls || []); globalThis.exportCalls.push(req.url);
      if ((globalThis.role || 'admin') !== 'admin') return err(res, 403, 'You do not have permission to do that.');
      if (globalThis.exportFail) return err(res, 400, 'More than 10,000 reservations match. Narrow the dates or filters and try again.');
      const csv = (name, text) => { res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` }); res.end(text); };
      if (p === '/api/reservations/export') return csv(csvFilename('reservations', q.get('date') || 'all'), toCsv(X.reservationColumns, reservations.map(row)));
      if (p === '/api/reports/unpaid/export') return csv(csvFilename('unpaid', '2026-12-15'), toCsv(X.unpaidColumns, unpaidList().map(row)));
      return csv(csvFilename('report', p.split('/')[3]), toCsv(X.refundColumns, []));
    }
    if (p === '/__exports') return send(res, 200, globalThis.exportCalls || []);
    if (p === '/__exportfail') { globalThis.exportFail = q.get('on') === '1'; return send(res, 200, {}); }
    if (p === '/api/courts/order' && req.method === 'PUT') {
      globalThis.orderCalls = (globalThis.orderCalls || 0) + 1;
      if (globalThis.failOrder) return err(res, 409, 'The list of courts has changed. Refresh the page and try again.');
      const next = body.ids.map((i) => courts.find((c) => c._id === i)); courts.splice(0, courts.length, ...next); return send(res, 200, { items: courts });
    }
    if (p === '/__failorder') { globalThis.failOrder = q.get('on') === '1'; return send(res, 200, {}); }
    if (p === '/api/courts') return send(res, 200, { items: courts });

    if (p === '/api/dashboard/summary') {
      const date = q.get('date') || '2026-12-15'; const monthFrom = date.slice(0, 7) + '-01';
      const act = reservations.filter((r) => r.date === date && r.status !== 'cancelled').sort((a, b) => a.startHour - b.startHour);
      const un = unpaidList(date); const tot = unpaidTotals(un, date);
      return send(res, 200, { date, monthFrom, reservationsToday: { count: act.length, hours: act.reduce((s, r) => s + r.hours, 0), bookedAmount: act.reduce((s, r) => s + r.totalAmount, 0) }, collectedToday: collected(date, date).total, paymentsToday: [...collected(date, date).totals.values()].reduce((n, x) => n + x.count, 0), collectedTodayByMethod: Object.fromEntries(Object.entries(collected(date, date).byMethod).filter(([, v]) => v > 0)), collectedMonth: collected(monthFrom, date).total, unpaid: tot, reservations: act.map(row), needsPayment: un.slice(0, 5).map((r) => ({ ...row(r), overdue: r.date < date })) });
    }
    if (p === '/api/reports/revenue') return guard(res, () => {
      const groupBy = q.get('groupBy') || 'day'; const to = q.get('to') || '2026-12-15';
      const d = defaultRange({ groupBy, to }); const from = q.get('from') || d.from;
      assertRange({ from, to, groupBy });
      const c = collected(from, to, groupBy); const series = fillSeries({ from, to, groupBy, totals: c.totals });
      return send(res, 200, { from, to, groupBy, series, total: series.reduce((s, b) => s + b.total, 0), paymentCount: series.reduce((s, b) => s + b.count, 0), byMethod: c.byMethod });
    });
    if (p === '/api/reports/utilization') return guard(res, () => {
      const from = q.get('from') || '2026-12-15'; const to = q.get('to') || from; const days = assertRange({ from, to, groupBy: 'utilization' });
      const bookedByCourt = new Map(); slots.filter((s) => s.isActive && s.date >= from && s.date <= to).forEach((s) => bookedByCourt.set(s.court, (bookedByCourt.get(s.court) || 0) + 1));
      return send(res, 200, { from, to, days, openHour: settings.openHour, closeHour: settings.closeHour, ...utilizationRows({ courts, bookedByCourt, days, settings }) });
    });
    if (p === '/api/reports/unpaid') {
      const date = q.get('date') || '2026-12-15'; const un = unpaidList(date); const refunds = reservations.filter((r) => r.status === 'cancelled' && r.amountPaid > 0);
      return send(res, 200, { today: date, ...unpaidTotals(un, date), truncated: false, items: un.map((r) => ({ ...row(r), overdue: r.date < date })), refundsDue: { count: refunds.length, amount: refunds.reduce((s, r) => s + r.amountPaid, 0), items: refunds.map(row) } });
    }
    if (p === '/api/schedule') return send(res, 200, day(q.get('date') || manilaDate()));
    if (p === '/api/availability/walk-in') {
      const d = day('2026-12-15'); const pick = pickWalkInCourt(d);
      if (pick.reason) return err(res, 409, 'No court free.');
      return send(res, 200, { date: d.date, startHour: pick.hour, endHour: pick.hour + 1, court: { _id: pick.court._id, name: pick.court.name }, customer: walkIn });
    }
    if (p === '/api/availability') {
      const d = day(q.get('date') || manilaDate()); const c = d.courts.find((x) => x._id === q.get('court'));
      return send(res, 200, { date: d.date, now: d.now, court: { _id: c._id }, ...availabilityForCourt(c) });
    }
    // add-ons
    if (p === '/api/addons' && req.method === 'GET') return send(res, 200, { items: addons.filter((a) => q.get('active') === null || String(a.isActive) === q.get('active')).sort((a, b) => a.name.localeCompare(b.name)) });
    if (p === '/api/addons' && req.method === 'POST') { if (addons.some((a) => a.name === body.name)) return err(res, 409, 'That name is already in use.'); const a = { _id: id('ad'), ...body }; addons.push(a); return send(res, 201, a); }
    if ((m = /^\/api\/addons\/(\w+)$/.exec(p))) { const a = addons.find((x) => x._id === m[1]); if (!a) return err(res, 404, 'Add-on not found.'); if (req.method === 'PUT') Object.assign(a, body); if (req.method === 'DELETE') a.isActive = false; return send(res, 200, req.method === 'DELETE' ? { item: a } : a); }
    // customers
    if (p === '/api/customers' && req.method === 'GET') {
      const s = (q.get('search') || '').toLowerCase(); const limit = +q.get('limit') || 20;
      const all = customers.filter((c) => c.isActive && (!s || c.fullName.toLowerCase().includes(s) || c.contactNumber.includes(s)));
      return send(res, 200, { items: all.slice(0, limit).map((c) => ({ ...c, bookingCount: reservations.filter((r) => r.customer === c._id && r.status !== 'cancelled').length })), total: all.length, page: 1, limit });
    }
    if (p === '/api/customers' && req.method === 'POST') { if ((body.notes || '').length > 120) return err(res, 400, 'Please fix the highlighted fields.', [{ path: 'body.notes', message: 'Notes can be up to 120 characters.' }]); const c = { _id: id('n'), isActive: true, ...body }; customers.push(c); return send(res, 201, c); }
    if ((m = /^\/api\/customers\/(\w+)\/reservations$/.exec(p))) {
      // Paged like the real API: newest first, 20 per page by default, and totals over ALL of the customer's bookings.
      const page = Math.max(1, +q.get('page') || 1); const limit = Math.min(100, Math.max(1, +q.get('limit') || 20));
      const mine = reservations.filter((r) => r.customer === m[1]).sort((a, b) => (a.date === b.date ? b.startHour - a.startHour : a.date < b.date ? 1 : -1));
      const counted = mine.filter((r) => r.status !== 'cancelled');
      const totals = { bookings: counted.length, paid: counted.reduce((n, r) => n + r.amountPaid, 0), owing: counted.reduce((n, r) => n + Math.max(r.totalAmount - r.amountPaid, 0), 0) };
      return send(res, 200, { items: mine.slice((page - 1) * limit, page * limit).map(row), total: mine.length, page, limit, totals });
    }
    if ((m = /^\/api\/customers\/(\w+)$/.exec(p)) && req.method === 'GET') { const c = cust(m[1]); return c ? send(res, 200, c) : err(res, 404, 'Customer not found.'); }
    // reservations
    if (p === '/api/reservations' && req.method === 'GET') {
      const s = (q.get('search') || '').toLowerCase(); const page = +q.get('page') || 1, limit = +q.get('limit') || 20;
      let all = reservations.filter((r) => (!q.get('status') || r.status === q.get('status')) && (!q.get('paymentStatus') || r.paymentStatus === q.get('paymentStatus')) && (!q.get('court') || r.court === q.get('court')) && (!q.get('from') || r.date >= q.get('from')) && (!q.get('to') || r.date <= q.get('to')) && (!s || r.reservationCode.toLowerCase().includes(s) || cust(r.customer).fullName.toLowerCase().includes(s)));
      all = all.sort((a, b) => (a.date === b.date ? b.startHour - a.startHour : a.date < b.date ? 1 : -1));
      return send(res, 200, { items: all.slice((page - 1) * limit, page * limit).map(row), total: all.length, page, limit });
    }
    if (p === '/api/reservations' && req.method === 'POST') return guard(res, () => {
      const court = courts.find((c) => c._id === body.court); const customer = cust(body.customer);
      if (!court) return err(res, 404, 'Court not found.'); if (!customer) return err(res, 404, 'Customer not found.');
      validateBookingWindow({ court, settings, date: body.date, startHour: body.startHour, endHour: body.endHour, nowDate: NOW });
      for (let h = body.startHour; h < body.endHour; h++) if (slots.some((s) => s.court === body.court && s.date === body.date && s.hour === h && s.isActive)) return err(res, 409, `${hourLabel(h)} is already booked on ${court.name} for ${body.date}.`);
      globalThis.lastPost = body;
      const addOnReq = body.addOns ?? [];
      const r = add(body.court, body.date, body.startHour, body.endHour, body.customer, 0, 'reserved', addOnReq);
      if (body.payment) { if (body.payment.amount > r.totalAmount) { reservations.pop(); slots = slots.filter((s) => s.reservation !== r._id); return err(res, 400, 'The deposit is more than the total.'); } r.payments.push({ _id: id('p'), ...body.payment, paidAt: NOW.toISOString(), receivedBy: { _id: 'u1', name: 'Boss' } }); recompute(r); }
      r.notes = body.notes || '';
      return send(res, 201, full(r));
    });
    if (p === '/api/reservations/deletions') {
      if ((globalThis.role || 'admin') !== 'admin') return err(res, 403, 'You do not have permission to do that.');
      const page = +q.get('page') || 1, limit = +q.get('limit') || 20; const all = [...deletions].reverse();
      return send(res, 200, { items: all.slice((page - 1) * limit, page * limit), total: all.length, page, limit });
    }
    if ((m = /^\/api\/reservations\/(\w+)$/.exec(p)) && req.method === 'DELETE') {
      if ((globalThis.role || 'admin') !== 'admin') return err(res, 403, 'You do not have permission to do that.');
      const r = reservations.find((x) => x._id === m[1]); if (!r) return err(res, 404, 'Reservation not found.');
      globalThis.deleteCalls = (globalThis.deleteCalls || 0) + 1;
      deletions.push({ _id: id('del'), reservationCode: r.reservationCode, customerName: cust(r.customer).fullName, courtName: courts.find((c) => c._id === r.court).name, date: r.date, startHour: r.startHour, endHour: r.endHour, status: r.status, totalAmount: r.totalAmount, amountPaid: r.amountPaid, paymentCount: r.payments.length, reason: body.reason || '', deletedByName: 'Boss', deletedAt: NOW.toISOString() });
      slots = slots.filter((x) => x.reservation !== r._id); reservations = reservations.filter((x) => x._id !== r._id);
      return send(res, 200, { deleted: true, reservationCode: r.reservationCode });
    }
    if ((m = /^\/api\/reservations\/(\w+)(?:\/(cancel|status|payments)(?:\/(\w+))?)?$/.exec(p))) {
      const r = reservations.find((x) => x._id === m[1]); if (!r) return err(res, 404, 'Reservation not found.');
      const sub = m[2];
      if (!sub && req.method === 'GET') return send(res, 200, full(r));
      return guard(res, () => {
        if (!sub && req.method === 'PUT') {
          if (body.notes !== undefined) r.notes = body.notes;
          if (body.addOns !== undefined) {
            if (r.status !== 'reserved') return err(res, 409, 'Add-ons can only be changed while the reservation is reserved.');
            const list = buildAddOns({ catalog: addons, existing: r.addOns, requested: body.addOns }).map((x) => ({ _id: id('a'), ...x, item: String(x.item) }));
            const money = summarizeMoney({ slotTotal: slotTotal(r._id), addOns: list, payments: r.payments });
            if (money.totalAmount < money.amountPaid) return err(res, 400, 'That would make the total lower than what was already paid. Void a payment first.');
            r.addOns = list; Object.assign(r, money);
          }
          return send(res, 200, full(r));
        }
        if (sub === 'cancel') { assertCanChangeStatus({ reservation: r, to: 'cancelled', nowDate: NOW }); r.status = 'cancelled'; r.cancelReason = body.reason || ''; slots.filter((s) => s.reservation === r._id).forEach((s) => (s.isActive = false)); return send(res, 200, full(r)); }
        if (sub === 'status') { assertCanChangeStatus({ reservation: r, to: body.status, nowDate: NOW }); r.status = body.status; return send(res, 200, full(r)); }
        if (sub === 'payments' && req.method === 'POST') { assertCanAddPayment({ reservation: r, amount: body.amount }); r.payments.push({ _id: id('p'), amount: body.amount, method: body.method, referenceNo: body.referenceNo, paidAt: NOW.toISOString(), receivedBy: { _id: 'u1', name: 'Boss' } }); recompute(r); return send(res, 201, full(r)); }
        if (sub === 'payments' && req.method === 'DELETE') { const pay = r.payments.find((x) => x._id === m[3]); if (pay.voidedAt) return err(res, 409, 'That payment was already voided.'); pay.voidedAt = NOW.toISOString(); pay.voidReason = body.reason; recompute(r); return send(res, 200, full(r)); }
      });
    }
    if (p === '/__reset') return send(res, 200, globalThis.lastReset || {});
    if (p === '/__last') return send(res, 200, globalThis.lastPost || {});
    err(res, 404, 'nope');
  });
}).listen(5000);

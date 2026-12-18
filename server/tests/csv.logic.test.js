// CSV building, export columns, and who may export. No database needed (only User is stubbed).
import { describe, it, expect, beforeAll, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { BOM, cell, csvFilename, neutralize, toCsv } from '../src/lib/csv.js';
import { addOnsText, refundColumns, reservationColumns, revenueColumns, unpaidColumns, utilizationColumns } from '../src/lib/exportRows.js';

process.env.JWT_SECRET = 'test-secret-test-secret-test-secret';
const hash = bcrypt.hashSync('Secret123!', 4);
const mk = (_id, username, role) => ({ _id, username, role, isActive: true, passwordHash: hash, toJSON() { return { _id, username, role }; } });
const people = [mk('a'.repeat(24), 'boss', 'admin'), mk('b'.repeat(24), 'clerk', 'staff')];
vi.mock('../src/models/User.js', () => ({
  default: { findOne: async ({ username }) => people.find((p) => p.username === username) ?? null, findById: async (id) => people.find((p) => p._id === id) ?? null },
}));

describe('cell', () => {
  it('writes plain text and numbers as they are', () => {
    expect(cell('Court 1')).toBe('Court 1');
    expect(cell(450)).toBe('450');
    expect(cell(0)).toBe('0');
  });
  it('leaves empty values empty', () => {
    expect(cell(null)).toBe('');
    expect(cell(undefined)).toBe('');
    expect(cell(NaN)).toBe('');
  });
  it('writes yes/no for true/false', () => {
    expect(cell(true)).toBe('Yes');
    expect(cell(false)).toBe('No');
  });
  it('quotes text with commas, quotes or line breaks, and doubles inner quotes', () => {
    expect(cell('Lim, Anna')).toBe('"Lim, Anna"');
    expect(cell('said "hi"')).toBe('"said ""hi"""');
    expect(cell('line1\nline2')).toBe('"line1\nline2"');
  });
  it('keeps Filipino names and the peso sign intact', () => {
    expect(cell('Niño Dela Peña ₱')).toBe('Niño Dela Peña ₱');
  });
});

describe('formula injection', () => {
  it.each(['=1+1', '+63917', '-5', '@SUM(A1)', '\tcmd', '\rcmd', '=HYPERLINK("http://x","y")'])('neutralizes %j', (v) => {
    expect(neutralize(v).startsWith("'")).toBe(true);
    expect(cell(v).replace(/^"/, '').startsWith("'")).toBe(true);
  });
  it('does not touch text that merely contains those characters later on', () => {
    expect(neutralize('a=b')).toBe('a=b');
    expect(neutralize('Mon - Fri')).toBe('Mon - Fri');
    expect(cell('2026-12-18')).toBe('2026-12-18');
  });
  it('does not touch real numbers, even negative ones', () => {
    expect(cell(-250)).toBe('-250');
  });
  it('neutralizes the dangerous start of a quoted cell too', () => {
    expect(cell('=A1,B1')).toBe('"\'=A1,B1"');
  });
});

describe('toCsv', () => {
  const cols = [{ header: 'Name', value: (r) => r.n }, { header: 'Total (PHP)', value: (r) => r.t }];
  it('starts with the BOM, uses CRLF and ends with a line break', () => {
    const out = toCsv(cols, [{ n: 'A', t: 1 }, { n: 'B, C', t: 2 }]);
    expect(out.startsWith(BOM + 'Name,Total (PHP)\r\n')).toBe(true);
    expect(out).toBe(BOM + 'Name,Total (PHP)\r\nA,1\r\n"B, C",2\r\n');
  });
  it('still writes the header when there are no rows', () => {
    expect(toCsv(cols, [])).toBe(BOM + 'Name,Total (PHP)\r\n');
  });
});

describe('csvFilename', () => {
  it('joins parts and keeps only safe characters', () => {
    expect(csvFilename('reservations', '2026-12-18')).toBe('reservations_2026-12-18.csv');
    expect(csvFilename('a b/c"d', null, 'x')).toBe('a-b-c-d_x.csv');
  });
});

describe('export columns', () => {
  const reservation = {
    reservationCode: 'PB-20261218-001', date: '2026-12-18', startHour: 17, endHour: 19, hours: 2,
    court: { name: 'Court 2' }, customer: { fullName: 'Anna Lim', contactNumber: '09171112222' },
    status: 'no_show', paymentStatus: 'partial', totalAmount: 900, amountPaid: 400, balance: 500, refundDue: 0,
    addOns: [{ name: 'Paddle rental', qty: 2 }, { name: 'Balls', qty: 1 }], notes: '=boom', cancelReason: undefined,
  };
  const row = (cols, r) => Object.fromEntries(cols.map((c) => [c.header, c.value(r)]));
  it('reservations: readable times, labels and add-ons', () => {
    const out = row(reservationColumns, reservation);
    expect(out).toMatchObject({ Code: 'PB-20261218-001', Start: '5 PM', End: '7 PM', Hours: 2, Court: 'Court 2', Customer: 'Anna Lim', Status: 'No-show', Payment: 'Partly paid', 'Total (PHP)': 900, 'Balance (PHP)': 500, 'Add-ons': 'Paddle rental x2; Balls x1' });
    expect(toCsv(reservationColumns, [reservation])).toContain(",'=boom,");
  });
  it('reservations: an end hour of 24 reads 12 AM', () => {
    expect(row(reservationColumns, { ...reservation, endHour: 24 }).End).toBe('12 AM');
  });
  it('reservations: tolerates a deleted court or customer', () => {
    expect(() => toCsv(reservationColumns, [{ ...reservation, court: null, customer: null }])).not.toThrow();
  });
  it('add-ons text is empty when there are none', () => {
    expect(addOnsText([])).toBe('');
    expect(addOnsText(undefined)).toBe('');
  });
  it('revenue: month or day heading, one row per bucket', () => {
    expect(revenueColumns('month')[0].header).toBe('Month');
    expect(revenueColumns('day')[0].header).toBe('Date');
    expect(toCsv(revenueColumns('day'), [{ key: '2026-12-01', total: 0, count: 0 }, { key: '2026-12-02', total: 1200, count: 3 }])).toBe(
      BOM + 'Date,Payments,Collected (PHP)\r\n2026-12-01,0,0\r\n2026-12-02,3,1200\r\n',
    );
  });
  it('utilization: a court under maintenance has an empty percentage', () => {
    const csv = toCsv(utilizationColumns, [
      { name: 'Court 1', type: 'outdoor', status: 'active', bookedHours: 8, availableHours: 16, utilization: 50 },
      { name: 'Court 3', type: 'indoor', status: 'maintenance', bookedHours: 0, availableHours: 0, utilization: null },
    ]);
    expect(csv).toContain('Court 1,outdoor,active,8,16,50\r\n');
    expect(csv).toContain('Court 3,indoor,maintenance,0,0,\r\n');
  });
  it('unpaid and refunds: overdue as Yes/No and the refund amount', () => {
    expect(row(unpaidColumns, { ...reservation, overdue: true }).Overdue).toBe(true);
    expect(toCsv(unpaidColumns, [{ ...reservation, overdue: false }])).toContain(',No\r\n');
    expect(row(refundColumns, { ...reservation, refundDue: 300, cancelReason: 'Rain' })).toMatchObject({ 'Refund due (PHP)': 300, 'Cancel reason': 'Rain' });
  });
});

describe('export permissions and validation', () => {
  let boss;
  let clerk;
  beforeAll(async () => {
    const { createApp } = await import('../src/app.js');
    boss = request.agent(createApp());
    clerk = request.agent(createApp());
    await boss.post('/api/auth/login').send({ username: 'boss', password: 'Secret123!' });
    await clerk.post('/api/auth/login').send({ username: 'clerk', password: 'Secret123!' });
  });
  const urls = ['/api/reservations/export', '/api/reports/revenue/export', '/api/reports/utilization/export', '/api/reports/unpaid/export', '/api/reports/refunds/export'];
  it.each(urls)('staff get 403 on %s', async (url) => {
    expect((await clerk.get(url)).status).toBe(403);
  });
  it.each(urls)('logged-out visitors get 401 on %s', async (url) => {
    const { createApp } = await import('../src/app.js');
    expect((await request(createApp()).get(url)).status).toBe(401);
  });
  it('rejects bad filters before touching the database', async () => {
    expect((await boss.get('/api/reservations/export?date=nope')).status).toBe(400);
    expect((await boss.get('/api/reservations/export?status=weird')).status).toBe(400);
    expect((await boss.get('/api/reservations/export?court=123')).status).toBe(400);
    expect((await boss.get('/api/reports/revenue/export?from=2026-12-10&to=2026-12-01')).status).toBe(400);
    expect((await boss.get('/api/reports/revenue/export?groupBy=year')).status).toBe(400);
    expect((await boss.get('/api/reports/utilization/export?from=2026-02-30')).status).toBe(400);
    expect((await boss.get('/api/reports/unpaid/export?date=x')).status).toBe(400);
  });
});

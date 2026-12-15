// Report rules that need no database: ranges, bucket filling, utilization maths and unpaid totals.
import { describe, it, expect } from 'vitest';
import { assertRange, bucketOf, defaultRange, fillSeries, unpaidTotals, utilizationRows } from '../src/services/reportService.js';
import { addDays, daysInclusive, eachDay, firstOfMonth, firstOfMonthsAgo, startOfDayManila } from '../src/lib/dates.js';

const statusOf = (fn) => {
  try {
    fn();
    return 200;
  } catch (e) {
    return e.status;
  }
};

describe('date helpers', () => {
  it('counts days inclusively, across month and year ends', () => {
    expect(daysInclusive('2026-12-15', '2026-12-15')).toBe(1);
    expect(daysInclusive('2026-12-01', '2026-12-15')).toBe(15);
    expect(daysInclusive('2026-12-30', '2027-01-02')).toBe(4);
    expect(daysInclusive('2026-12-16', '2026-12-15')).toBe(0);
  });
  it('lists each day in order', () => {
    expect(eachDay('2026-02-27', '2026-03-02')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
    expect(eachDay('2026-12-16', '2026-12-15')).toEqual([]);
  });
  it('knows month starts', () => {
    expect(firstOfMonth('2026-12-15')).toBe('2026-12-01');
    expect(firstOfMonthsAgo('2026-12-16', 11)).toBe('2026-01-01');
    expect(firstOfMonthsAgo('2026-02-10', 3)).toBe('2025-11-01');
  });
  it('a Manila day starts at 16:00 UTC the evening before', () => {
    expect(startOfDayManila('2026-12-15').toISOString()).toBe('2026-12-14T16:00:00.000Z');
  });
});

describe('assertRange', () => {
  it('accepts normal ranges and a single day', () => {
    expect(assertRange({ from: '2026-12-15', to: '2026-12-15' })).toBe(1);
    expect(assertRange({ from: '2026-01-01', to: '2026-12-31' })).toBe(365);
  });
  it('rejects a reversed range (400)', () => {
    expect(statusOf(() => assertRange({ from: '2026-12-16', to: '2026-12-15' }))).toBe(400);
  });
  it('limits day grouping to 366 days but allows months over a longer range', () => {
    expect(statusOf(() => assertRange({ from: '2025-01-01', to: '2026-12-31', groupBy: 'day' }))).toBe(400);
    expect(statusOf(() => assertRange({ from: '2025-01-01', to: '2026-12-31', groupBy: 'month' }))).toBe(200);
    expect(statusOf(() => assertRange({ from: '2015-01-01', to: '2026-12-31', groupBy: 'month' }))).toBe(400);
  });
});

describe('bucketing', () => {
  it('buckets by day or by month', () => {
    expect(bucketOf('2026-12-15', 'day')).toBe('2026-12-15');
    expect(bucketOf('2026-12-15', 'month')).toBe('2026-12');
  });
  it('fills days with no payments with zero, in order', () => {
    const totals = new Map([['2026-12-13', { total: 100, count: 1 }], ['2026-12-15', { total: 950, count: 3 }]]);
    expect(fillSeries({ from: '2026-12-13', to: '2026-12-15', groupBy: 'day', totals })).toEqual([
      { key: '2026-12-13', total: 100, count: 1 },
      { key: '2026-12-14', total: 0, count: 0 },
      { key: '2026-12-15', total: 950, count: 3 },
    ]);
  });
  it('fills months, including empty months in the middle', () => {
    const totals = new Map([['2026-10', { total: 500, count: 2 }], ['2026-12', { total: 100, count: 1 }]]);
    const series = fillSeries({ from: '2026-10-15', to: '2026-12-20', groupBy: 'month', totals });
    expect(series.map((b) => [b.key, b.total])).toEqual([['2026-10', 500], ['2026-11', 0], ['2026-12', 100]]);
  });
  it('defaults to 30 days or 12 months ending on the given day', () => {
    expect(defaultRange({ to: '2026-12-15' })).toEqual({ from: '2026-11-16', to: '2026-12-15' });
    expect(defaultRange({ groupBy: 'month', to: '2026-12-15' })).toEqual({ from: '2026-01-01', to: '2026-12-15' });
    expect(daysInclusive(...Object.values(defaultRange({ to: '2026-12-15' })))).toBe(30);
  });
});

describe('utilizationRows', () => {
  const settings = { openHour: 6, closeHour: 22 }; // 16 open hours a day
  const courts = [
    { _id: 'c1', name: 'Court 1', type: 'outdoor', status: 'active' },
    { _id: 'c2', name: 'Court 2', type: 'outdoor', status: 'active' },
    { _id: 'c3', name: 'Court 3', type: 'indoor', status: 'maintenance' },
  ];
  it('divides booked hours by open hours of each active court', () => {
    const { courts: rows, overall } = utilizationRows({ courts, bookedByCourt: new Map([['c1', 4], ['c2', 1]]), days: 1, settings });
    expect(rows[0]).toMatchObject({ bookedHours: 4, availableHours: 16, utilization: 25 });
    expect(rows[1]).toMatchObject({ bookedHours: 1, availableHours: 16, utilization: 6 }); // 6.25 rounds down
    expect(overall).toEqual({ bookedHours: 5, availableHours: 32, utilization: 16 }); // 15.6 rounds up
  });
  it('leaves a maintenance court out of the percentage (null) and out of the overall figure', () => {
    const { courts: rows, overall } = utilizationRows({ courts, bookedByCourt: new Map([['c3', 8], ['c1', 8]]), days: 1, settings });
    expect(rows[2]).toMatchObject({ status: 'maintenance', availableHours: 0, utilization: null, bookedHours: 8 });
    expect(overall).toEqual({ bookedHours: 8, availableHours: 32, utilization: 25 });
  });
  it('scales available hours by the number of days', () => {
    const { courts: rows } = utilizationRows({ courts, bookedByCourt: new Map([['c1', 5]]), days: 3, settings });
    expect(rows[0]).toMatchObject({ availableHours: 48, utilization: 10 });
  });
  it('gives null overall when there is no active court', () => {
    const { overall } = utilizationRows({ courts: [courts[2]], bookedByCourt: new Map(), days: 1, settings });
    expect(overall.utilization).toBeNull();
  });
});

describe('unpaidTotals', () => {
  const items = [
    { date: '2026-12-13', balance: 350 },
    { date: '2026-12-15', balance: 150 },
    { date: '2026-12-15', balance: 900 },
  ];
  it('totals everything and splits out what is overdue (play date before today)', () => {
    expect(unpaidTotals(items, '2026-12-15')).toEqual({ count: 3, balance: 1400, overdueCount: 1, overdueBalance: 350 });
  });
  it('nothing is overdue on the day itself, and an empty list is all zeros', () => {
    expect(unpaidTotals(items, '2026-12-13').overdueCount).toBe(0);
    expect(unpaidTotals([], '2026-12-15')).toEqual({ count: 0, balance: 0, overdueCount: 0, overdueBalance: 0 });
  });
  it('addDays still agrees with the helpers', () => {
    expect(addDays('2026-12-15', -29)).toBe('2026-11-16');
  });
});

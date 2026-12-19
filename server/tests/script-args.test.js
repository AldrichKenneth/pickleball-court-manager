// The options of `npm run reset` and `npm run seed:load`. A typo must be an error, never silently ignored.
import { describe, it, expect } from 'vitest';
import {
  UsageError, confirmationMatches, hostFromUri, isLoadDatabase, LOAD_DEFAULTS, LOAD_LIMITS, parseLoadArgs, parseResetArgs,
} from '../src/lib/scriptArgs.js';

describe('parseResetArgs', () => {
  it('defaults to a full reset with a backup', () => {
    expect(parseResetArgs([])).toEqual({ keepSetup: false, backup: true, samples: false, demo: false, confirm: null });
  });
  it('reads each option', () => {
    expect(parseResetArgs(['--keep-setup', '--no-backup', '--confirm=pickleball_manager'])).toMatchObject({ keepSetup: true, backup: false, confirm: 'pickleball_manager' });
    expect(parseResetArgs(['--samples', '--demo'])).toMatchObject({ samples: true, demo: true });
  });
  it('rejects a misspelled option instead of ignoring it', () => {
    expect(() => parseResetArgs(['--keep-setpu'])).toThrow(UsageError);
    expect(() => parseResetArgs(['--keep-setpu'])).toThrow(/Unknown option "--keep-setpu"/);
  });
  it('rejects stray words, flags given a value, and --confirm without one', () => {
    expect(() => parseResetArgs(['everything'])).toThrow(UsageError);
    expect(() => parseResetArgs(['--keep-setup=yes'])).toThrow(/does not take a value/);
    expect(() => parseResetArgs(['--confirm'])).toThrow(/needs a value/);
    expect(() => parseResetArgs(['--confirm='])).toThrow(/needs a value/);
  });
  it('will not mix keeping the setup with sample data (which adds the default courts)', () => {
    expect(() => parseResetArgs(['--keep-setup', '--samples'])).toThrow(/cannot be combined/);
    expect(() => parseResetArgs(['--keep-setup', '--demo'])).toThrow(/cannot be combined/);
  });
});

describe('confirmationMatches', () => {
  it('needs the exact database name (surrounding spaces are fine)', () => {
    expect(confirmationMatches('pickleball_manager', 'pickleball_manager')).toBe(true);
    expect(confirmationMatches('  pickleball_manager \n', 'pickleball_manager')).toBe(true);
  });
  it('rejects anything else, including yes, a different case, empty and nothing', () => {
    for (const typed of ['yes', 'y', 'Pickleball_Manager', 'pickleball', '', undefined, null]) {
      expect(confirmationMatches(typed, 'pickleball_manager')).toBe(false);
    }
    expect(confirmationMatches('', '')).toBe(false);
  });
});

describe('parseLoadArgs', () => {
  it('uses the defaults: a small venue with 4 courts, 120 customers and 10 days of history, timing report on', () => {
    expect(LOAD_DEFAULTS).toEqual({ days: 10, customers: 120, courts: 4 });
    expect(parseLoadArgs([])).toEqual({ days: 10, customers: 120, courts: 4, fresh: false, check: true });
  });
  it('reads the options, including the stress-test settings', () => {
    expect(parseLoadArgs(['--days=30', '--customers=500', '--courts=8', '--fresh', '--no-check'])).toEqual({ days: 30, customers: 500, courts: 8, fresh: true, check: false });
    expect(parseLoadArgs(['--days=365', '--courts=12', '--customers=3000'])).toMatchObject({ days: 365, courts: 12, customers: 3000, fresh: false, check: true });
  });
  it('keeps every number inside its limits, and days must be whole', () => {
    for (const bad of ['--days=0', '--days=1096', '--days=2.5', '--days=abc', '--customers=0', '--customers=20001', '--customers=10.5', '--courts=0', '--courts=25']) {
      expect(() => parseLoadArgs([bad]), bad).toThrow(UsageError);
    }
    expect(() => parseLoadArgs(['--days=1', '--customers=1', '--courts=1'])).not.toThrow();
    expect(() => parseLoadArgs(['--days=1095', '--customers=20000', '--courts=24'])).not.toThrow();
    expect(LOAD_LIMITS.days).toEqual([1, 1095]);
  });
  it('says --years was replaced by --days instead of just calling it unknown', () => {
    expect(() => parseLoadArgs(['--years=2'])).toThrow(UsageError);
    expect(() => parseLoadArgs(['--years=2'])).toThrow(/replaced by --days/);
    expect(() => parseLoadArgs(['--years'])).toThrow(/replaced by --days/);
  });
  it('rejects unknown options and a missing value', () => {
    expect(() => parseLoadArgs(['--day=2'])).toThrow(/Unknown option/);
    expect(() => parseLoadArgs(['--days'])).toThrow(/needs a value/);
  });
});

describe('isLoadDatabase', () => {
  it('only accepts a database with "load" in its name', () => {
    expect(isLoadDatabase('pickleball_load')).toBe(true);
    expect(isLoadDatabase('PickleBall_LOADTEST')).toBe(true);
    for (const name of ['pickleball_manager', 'pickleball_demo', '', null, undefined]) expect(isLoadDatabase(name)).toBe(false);
  });
});

describe('hostFromUri', () => {
  it('shows the host and port and never the login details', () => {
    expect(hostFromUri('mongodb://127.0.0.1:27017/pickleball_manager')).toBe('127.0.0.1:27017');
    expect(hostFromUri('mongodb://owner:s3cret@db.example.com:27017/x?authSource=admin')).toBe('db.example.com:27017');
    expect(hostFromUri('mongodb+srv://u:p@cluster0.abc.mongodb.net/x')).toBe('cluster0.abc.mongodb.net');
    expect(hostFromUri('nonsense')).toBe('(unknown host)');
  });
});

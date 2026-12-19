// Command-line options for the two data scripts (npm run reset, npm run seed:load). Pure, so they can be unit tested.
// Unknown options are an ERROR, never ignored: a typo such as --keep-setpu must not quietly turn
// "keep my users and courts" into "wipe everything".

export class UsageError extends Error {}

// "--days=30" -> ["days", "30"]; "--fresh" -> ["fresh", true]. Anything that is not an option is a mistake.
// `removed` maps an option that used to exist to a hint, so an old habit gets a useful message instead of a bare "unknown".
function readOptions(argv, known, removed = {}) {
  const out = {};
  for (const arg of argv) {
    const match = /^--([a-z-]+)(?:=(.*))?$/.exec(arg);
    if (!match) throw new UsageError(`Unexpected "${arg}". Options look like --name or --name=value.`);
    const [, name, value] = match;
    if (name in removed) throw new UsageError(`"--${name}" no longer exists: ${removed[name]}`);
    if (!(name in known)) throw new UsageError(`Unknown option "--${name}". Allowed: ${Object.keys(known).map((k) => `--${k}`).join(', ')}.`);
    if (known[name] === 'flag' && value !== undefined) throw new UsageError(`"--${name}" does not take a value.`);
    if (known[name] === 'value' && (value === undefined || value === '')) throw new UsageError(`"--${name}" needs a value, like --${name}=3.`);
    out[name] = value ?? true;
  }
  return out;
}

// ---------- npm run reset ----------

const RESET_OPTIONS = { 'keep-setup': 'flag', 'no-backup': 'flag', samples: 'flag', demo: 'flag', confirm: 'value' };

// keepSetup: keep users, courts, settings and add-ons; delete only bookings, hours, customers and the deletion log.
// samples/demo: after a full reset, also add the sample customers and add-ons (and the demo week).
export function parseResetArgs(argv) {
  const o = readOptions(argv, RESET_OPTIONS);
  const result = {
    keepSetup: Boolean(o['keep-setup']),
    backup: !o['no-backup'],
    samples: Boolean(o.samples),
    demo: Boolean(o.demo),
    confirm: typeof o.confirm === 'string' ? o.confirm : null,
  };
  if (result.keepSetup && (result.samples || result.demo)) {
    throw new UsageError('--keep-setup cannot be combined with --samples or --demo (they add the default courts). Do a full reset for those.');
  }
  return result;
}

// What the person has to type before anything is deleted.
export const confirmationMatches = (typed, dbName) => typeof typed === 'string' && dbName !== '' && typed.trim() === dbName;

// ---------- npm run seed:load ----------

const LOAD_OPTIONS = { days: 'value', customers: 'value', courts: 'value', fresh: 'flag', 'no-check': 'flag' };
const LOAD_REMOVED = { years: 'it was replaced by --days=N (days of history before today), for example --days=365 for a year.' };
// The default is a small believable venue: 4 courts, 120 customers, 10 days of history (plus today and 3 days ahead).
// A stress test is the same thing made bigger: --days=365 --courts=12 --customers=3000.
export const LOAD_LIMITS = { days: [1, 1095], customers: [1, 20000], courts: [1, 24] };
export const LOAD_DEFAULTS = { days: 10, customers: 120, courts: 4 };

function readNumber(name, raw, { integer }) {
  if (raw === undefined) return LOAD_DEFAULTS[name];
  const n = Number(raw);
  const [low, high] = LOAD_LIMITS[name];
  if (!Number.isFinite(n) || n < low || n > high || (integer && !Number.isInteger(n))) {
    throw new UsageError(`--${name} must be ${integer ? 'a whole number' : 'a number'} from ${low} to ${high}.`);
  }
  return n;
}

export function parseLoadArgs(argv) {
  const o = readOptions(argv, LOAD_OPTIONS, LOAD_REMOVED);
  return {
    days: readNumber('days', o.days, { integer: true }),
    customers: readNumber('customers', o.customers, { integer: true }),
    courts: readNumber('courts', o.courts, { integer: true }),
    fresh: Boolean(o.fresh),
    check: !o['no-check'],
  };
}

// The load test fills a database with bookings (a lot of them in a stress test) and may wipe it. So it only ever runs against a
// database that has "load" in its name, which a real venue database never would.
export const isLoadDatabase = (dbName) => /load/i.test(dbName ?? '');

// "mongodb://user:pass@127.0.0.1:27017/db?x=1" -> "127.0.0.1:27017" (never the login details).
export function hostFromUri(uri) {
  const match = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/.exec(uri ?? '');
  return match ? match[1] : '(unknown host)';
}

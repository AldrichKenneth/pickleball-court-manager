// Helpers for the backup script. Pure, so they can be unit tested.
import { VENUE_TZ } from './dates.js';

// "pickleball_manager-2026-12-16_0215" (Manila time), so folders sort by date and never overwrite each other.
export function backupFolderName(dbName, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VENUE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${dbName}-${get('year')}-${get('month')}-${get('day')}_${get('hour')}${get('minute')}`;
}

// The database name is the last path segment of the connection string, without any ?options.
export function dbNameFromUri(uri) {
  const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/.exec(uri ?? '');
  return match ? decodeURIComponent(match[1]) : null;
}

// What the person should type to put a backup back.
export function restoreCommand(dbName, folder) {
  return `mongorestore --drop --nsInclude="${dbName}.*" "${folder}"`;
}

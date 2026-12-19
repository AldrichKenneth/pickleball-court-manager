// Usage: npm run reset                   -> wipe EVERYTHING in the database, then put back the defaults (like a fresh install)
//        npm run reset:bookings          -> keep users, courts, settings and add-ons; delete bookings, payments and customers
//        npm run reset -- --samples      -> after the wipe, also add sample customers and add-ons (--demo adds a demo week too)
//        npm run reset -- --no-backup    -> skip the automatic backup (not recommended)
//
// Nothing is deleted until you type the database name. A backup is taken first (it needs the MongoDB Database Tools,
// the same as `npm run backup`); if the backup fails, nothing is deleted.
import { spawnSync } from 'node:child_process';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import env from '../config/env.js';
import User from '../models/User.js';
import Court from '../models/Court.js';
import Customer from '../models/Customer.js';
import AddonItem from '../models/AddonItem.js';
import Setting from '../models/Setting.js';
import Slot from '../models/Slot.js';
import Reservation from '../models/Reservation.js';
import DeletionLog from '../models/DeletionLog.js';
import { getWalkInGuest } from '../services/customerService.js';
import { dbNameFromUri } from '../lib/backup.js';
import { UsageError, confirmationMatches, hostFromUri, parseResetArgs } from '../lib/scriptArgs.js';
import { countData, describeCounts, wipeActivity } from './resetData.js';

const sibling = (file) => fileURLToPath(new URL(file, import.meta.url));
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

let opts;
try {
  opts = parseResetArgs(process.argv.slice(2));
} catch (err) {
  if (!(err instanceof UsageError)) throw err;
  fail(`${err.message}\nExamples:  npm run reset   |   npm run reset:bookings   |   npm run reset -- --samples`);
}

const dbName = dbNameFromUri(env.mongoUri);
if (!dbName) fail('MONGODB_URI has no database name (expected mongodb://host:27017/<name>). Nothing was changed.');
const host = hostFromUri(env.mongoUri);

try {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
} catch {
  fail(`Could not reach MongoDB at ${host}. Is the MongoDB service running? Nothing was changed.`);
}
const counts = await countData({ User, Court, Setting, AddonItem, Customer, Reservation, Slot, DeletionLog });
const { gone, kept } = describeCounts(counts, opts.keepSetup);

console.log(`\nDatabase "${dbName}" on ${host}`);
console.log(`This will permanently delete: ${gone}.`);
if (kept) console.log(`It will keep: ${kept}.`);
else console.log('Afterwards the defaults come back: one admin, default settings and 3 courts.');
console.log(opts.backup ? 'A backup is taken first, so this can be undone.' : 'NO backup will be taken (--no-backup), so this cannot be undone.');

// ---- the confirmation ----
if (opts.confirm !== null) {
  if (!confirmationMatches(opts.confirm, dbName)) fail(`--confirm=${opts.confirm} does not match the database name "${dbName}". Nothing was changed.`);
} else {
  if (!process.stdin.isTTY) fail('This needs you to answer a question, so run it in a normal terminal window. Nothing was changed.');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const typed = await rl.question(`\nType the database name (${dbName}) to continue, or anything else to cancel: `);
  rl.close();
  if (!confirmationMatches(typed, dbName)) {
    console.log('Cancelled. Nothing was changed.');
    await mongoose.disconnect();
    process.exit(0);
  }
}

// ---- the backup ----
if (opts.backup) {
  console.log('\nBacking up first...');
  const backup = spawnSync(process.execPath, [sibling('backup.js')], { stdio: 'inherit' });
  if (backup.status !== 0) fail('\nThe backup did not finish, so NOTHING was deleted. Fix the problem above, or run again with --no-backup if you do not need one.');
}

// ---- the reset ----
if (opts.keepSetup) {
  const removed = await wipeActivity({ Reservation, Slot, Customer, DeletionLog });
  await getWalkInGuest(); // the shared customer used by the Walk-in button
  console.log(`\nDeleted ${removed.reservations.toLocaleString('en-PH')} bookings, ${removed.slots.toLocaleString('en-PH')} booked hours, ${removed.customers.toLocaleString('en-PH')} customers and ${removed.deletions.toLocaleString('en-PH')} deletion log entries.`);
  console.log('Users, courts, settings and add-ons were kept, and the Walk-in guest customer was put back. Nobody needs to log in again.');
  await mongoose.disconnect();
} else {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  console.log(`\nWiped "${dbName}". Putting the defaults back...\n`);
  const flags = [...(opts.samples ? ['--samples'] : []), ...(opts.demo ? ['--demo'] : [])];
  const seed = spawnSync(process.execPath, [sibling('seed.js'), ...flags], { stdio: 'inherit' });
  if (seed.status !== 0) fail('\nThe wipe worked but putting the defaults back failed. Run "npm run seed" to finish.');
  console.log('\nDone. The seed made 3 courts: re-add or rename yours on the Courts page. Anyone still logged in will be asked to log in again.');
}

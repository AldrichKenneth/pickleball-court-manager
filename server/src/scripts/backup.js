// Usage: npm run backup
// Saves the whole database into <project>/backups/<name>-<date>_<time>/ using mongodump (MongoDB Database Tools).
// The backups folder is in .gitignore, so customer data never goes to GitHub.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import env from '../config/env.js';
import { backupFolderName, dbNameFromUri, restoreCommand } from '../lib/backup.js';

const dbName = dbNameFromUri(env.mongoUri);
if (!dbName) {
  console.error('MONGODB_URI has no database name (expected mongodb://host:27017/<name>). Nothing was backed up.');
  process.exit(1);
}

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const out = path.join(projectRoot, 'backups', backupFolderName(dbName));
mkdirSync(out, { recursive: true });

console.log(`Backing up "${dbName}" to ${out}`);
const child = spawn('mongodump', [`--uri=${env.mongoUri}`, `--out=${out}`], { stdio: 'inherit' });

child.on('error', (err) => {
  if (err.code === 'ENOENT') {
    console.error('\nmongodump was not found. It comes with the MongoDB Database Tools:');
    console.error('  1. Download the Windows .msi from https://www.mongodb.com/try/download/database-tools');
    console.error('  2. Install it, then open a NEW terminal so the PATH is refreshed, and run this again.');
  } else {
    console.error(`\nCould not start mongodump: ${err.message}`);
  }
  process.exit(1);
});

child.on('close', (code) => {
  if (code !== 0) {
    console.error(`\nmongodump failed (exit code ${code}). Is MongoDB running?`);
    process.exit(1);
  }
  console.log('\nBackup finished.');
  console.log(`To restore it later:  ${restoreCommand(dbName, out)}`);
});

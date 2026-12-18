// CSV building for the admin exports. Pure functions, so they are unit tested without a database.

// Excel needs this byte-order mark at the start to read UTF-8 (₱, Ñ, accents) correctly.
export const BOM = '\uFEFF';

// A text cell that starts with = + - @ (or a tab / carriage return) can run as a formula when the file is opened in
// Excel or Google Sheets ("CSV injection"): a customer named "=HYPERLINK(...)" must not do anything. A leading
// apostrophe makes the spreadsheet show it as plain text. Real numbers are not text, so they are left alone.
export function neutralize(text) {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

export function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const text = neutralize(typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value));
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// columns: [{ header: 'Court', value: (row) => row.court?.name }, ...]
export function toCsv(columns, rows) {
  const lines = [columns.map((c) => cell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => cell(c.value(row))).join(','));
  return BOM + lines.join('\r\n') + '\r\n';
}

export function sendCsv(res, filename, text) {
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
  });
  res.send(text);
}

// Only letters, digits, - and _ so the name is safe in a header and on every operating system.
export const csvFilename = (...parts) => `${parts.filter(Boolean).join('_').replace(/[^A-Za-z0-9_-]/g, '-')}.csv`;

// Every free-text field has a ceiling. Each one accepts exactly its maximum and refuses one character more, with a
// plain-English message. The schemas are checked directly (no database, no login).
import { describe, it, expect } from 'vitest';
import { text } from '../src/lib/schemas.js';
import { courtBody } from '../src/routes/courts.js';
import { customerBody } from '../src/routes/customers.js';
import { addonBody } from '../src/routes/addons.js';
import { BOOKING_NOTES_MAX, REASON_MAX, createBody, paymentBody, reasonBody, updateBody } from '../src/routes/reservations.js';

const id = 'a'.repeat(24);
const court = { name: 'Court 1', offPeakRate: 300, peakRate: 400 };
const customer = { fullName: 'Maria Santos', contactNumber: '09171234567' };
const addon = { name: 'Paddle rental', unitPrice: 100 };
const booking = { customer: id, court: id, date: '2099-01-15', startHour: 18, endHour: 20 };
const x = (n) => 'x'.repeat(n);

// [label, schema, valid body, field name, the maximum, the words the message must contain]
const fields = [
  ['court name', courtBody, court, 'name', 60, 'the court name'],
  ['court notes', courtBody, court, 'notes', 300, 'the notes'],
  ['customer name', customerBody, customer, 'fullName', 80, 'the name'],
  ['customer contact number', customerBody, customer, 'contactNumber', 40, 'the contact number'],
  ['add-on name', addonBody, addon, 'name', 60, 'the name'],
  ['payment reference number', paymentBody, { amount: 100 }, 'referenceNo', 60, 'the reference number'],
  ['booking notes', createBody, booking, 'notes', BOOKING_NOTES_MAX, 'the notes'],
  ['booking notes when editing a booking', updateBody, { notes: '' }, 'notes', BOOKING_NOTES_MAX, 'the notes'],
  ['cancel / void / delete reason', reasonBody, {}, 'reason', REASON_MAX, 'the reason'],
];

describe.each(fields)('%s', (_label, schema, base, field, max, words) => {
  it(`accepts ${max} characters`, () => {
    expect(schema.safeParse({ ...base, [field]: x(max) }).success).toBe(true);
  });
  it(`refuses ${max + 1} characters with a friendly message`, () => {
    const r = schema.safeParse({ ...base, [field]: x(max + 1) });
    expect(r.success).toBe(false);
    const issue = r.error.issues.find((i) => i.path.includes(field));
    expect(issue.message).toBe(`Keep ${words} to ${max} characters or fewer.`);
  });
  it('counts the text after trimming spaces', () => {
    expect(schema.safeParse({ ...base, [field]: `  ${x(max)}  ` }).success).toBe(true);
  });
});

describe('other limits', () => {
  it('keeps the maximums the client can mirror', () => {
    expect([BOOKING_NOTES_MAX, REASON_MAX]).toEqual([300, 200]);
  });
  it('an email can be up to 254 characters and not one more', () => {
    const email = (n) => `${'a'.repeat(n - '@x.co'.length)}@x.co`;
    expect(customerBody.safeParse({ ...customer, email: email(254) }).success).toBe(true);
    expect(customerBody.safeParse({ ...customer, email: email(255) }).success).toBe(false);
  });
  it('the text helper trims and stays optional-friendly', () => {
    expect(text(5, 'the note').default('').parse(undefined)).toBe('');
    expect(text(5, 'the note').parse('  abc  ')).toBe('abc');
  });
});

// The friendly wording that replaces Zod's technical messages.
import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { friendlyMessage } from '../src/lib/zodMessages.js';

const msg = (schema, value) => schema.safeParse(value).error.issues[0].message;

describe('friendly validation messages', () => {
  it('a missing field is "required", not "expected string, received undefined"', () => {
    expect(msg(z.object({ a: z.string() }), {})).toBe('This field is required.');
    expect(msg(z.object({ a: z.number() }), {})).toBe('This field is required.');
  });
  it('wrong types ask for the right kind of value', () => {
    expect(msg(z.number(), 'abc')).toBe('Enter a number.');
    expect(msg(z.number().int(), 1.5)).toBe('Enter a whole number.');
    expect(msg(z.boolean(), 'yes')).toBe('Choose yes or no.');
  });
  it('limits and formats are plain', () => {
    expect(msg(z.string().min(1), '')).toBe('This field is required.');
    expect(msg(z.string().min(3), 'ab')).toBe('Use at least 3 characters.');
    expect(msg(z.string().max(1), 'ab')).toBe('Use at most 1 character.');
    expect(msg(z.number().min(1), 0)).toBe('Must be at least 1.');
    expect(msg(z.number().max(5), 6)).toBe('Must be at most 5.');
    expect(msg(z.email(), 'nope')).toBe('Enter a valid email address.');
    expect(msg(z.enum(['a', 'b']), 'c')).toBe('Choose one of the listed options.');
  });
  it('a message written on the schema still wins', () => {
    expect(msg(z.string().min(3, 'At least 3 characters.'), 'ab')).toBe('At least 3 characters.');
  });
  it('unknown issue kinds fall back to Zod (undefined)', () => {
    expect(friendlyMessage({ code: 'custom' })).toBeUndefined();
  });
});

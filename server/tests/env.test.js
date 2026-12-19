// The server must refuse to start with a missing, short or example JWT secret.
import { describe, it, expect, afterEach } from 'vitest';
import env, { assertEnv } from '../src/config/env.js';

const original = env.jwtSecret;
afterEach(() => {
  env.jwtSecret = original;
});

describe('assertEnv', () => {
  it('refuses a missing secret', () => {
    env.jwtSecret = '';
    expect(assertEnv).toThrow(/missing or too short/);
  });
  it('refuses a short secret', () => {
    env.jwtSecret = 'abc123';
    expect(assertEnv).toThrow(/missing or too short/);
  });
  it('refuses the example value from .env.example, and tells you how to make a real one', () => {
    env.jwtSecret = 'change-me-to-a-long-random-string';
    expect(assertEnv).toThrow(/example value/);
    expect(assertEnv).toThrow(/randomBytes/);
  });
  it('refuses other change-me placeholders, in any letter case', () => {
    env.jwtSecret = 'Change-Me-Please-Right-Now';
    expect(assertEnv).toThrow(/example value/);
  });
  it('accepts a long random secret', () => {
    env.jwtSecret = 'f3a9c1d27b8e4455a0c6e91d2b7f8a3c4d5e6f708192a3b4c5d6e7f8091a2b3c';
    expect(assertEnv).not.toThrow();
  });
});

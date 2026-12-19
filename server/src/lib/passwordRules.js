import { z } from 'zod';

// bcrypt only reads the first 72 BYTES of a password and ignores the rest. Letters are 1 byte each but accents and emoji
// take 2 to 4, so a limit counted in characters would let a long emoji password through with its tail silently unused.
export const BCRYPT_MAX_BYTES = 72;

export const newPassword = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .refine((s) => Buffer.byteLength(s, 'utf8') <= BCRYPT_MAX_BYTES, {
    message: `That password is too long. Use at most ${BCRYPT_MAX_BYTES} bytes (about ${BCRYPT_MAX_BYTES} letters; accents and emoji use more).`,
  });

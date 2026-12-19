// The server (bcrypt) only reads the first 72 BYTES of a password. Letters are 1 byte each, but accents and emoji take
// 2 to 4, so the limit is counted in bytes and not in characters. Same rule and wording as server/src/lib/passwordRules.js.
export const PASSWORD_MAX_BYTES = 72;
export const PASSWORD_TOO_LONG = `That password is too long. Use at most ${PASSWORD_MAX_BYTES} bytes (about ${PASSWORD_MAX_BYTES} letters; accents and emoji use more).`;
export const isPasswordTooLong = (s) => new TextEncoder().encode(s ?? '').length > PASSWORD_MAX_BYTES;

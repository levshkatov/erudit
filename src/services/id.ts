import { randomBytes, randomInt } from 'node:crypto';

/** No look-alike characters (0/o, 1/l/i) so a code is easy to read aloud */
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export const randomCode = (length: number): string =>
  Array.from({ length }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

export const randomToken = (bytes = 16): string => randomBytes(bytes).toString('base64url');

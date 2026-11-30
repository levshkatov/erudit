/** Word shape rules shared by the dictionary build, the server and the browser. Pure, no IO. */

export const WORD_MIN_LENGTH = 2;
export const WORD_MAX_LENGTH = 15;

/** а–я is one code point range (U+0430–U+044F) that excludes ё (U+0451). */
const WORD_SHAPE = new RegExp(`^[а-я]{${WORD_MIN_LENGTH},${WORD_MAX_LENGTH}}$`);

/** Lowercase, ё → е, trimmed. Does not check the shape. */
export const normalizeWord = (s: string): string => s.trim().toLowerCase().replaceAll('ё', 'е');

/** Only the 32 letters а–я (no ё, hyphens or spaces) and length 2..15. Expects a normalized word. */
export const isWordShape = (s: string): boolean => WORD_SHAPE.test(s);

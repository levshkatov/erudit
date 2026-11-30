/**
 * The tile bag: 106 letters + 3 jokers. Pure, shared with the browser.
 *
 * Designed with scripts/dictionary/analyze-bag.ts from letter frequencies in the game dictionary
 * (common words and all words up to 8 letters):
 * - counts are proportional to the frequency, every letter at least 1; vowels are 41.5% of the
 *   letters (40% in the words, slightly more to keep racks playable);
 * - values grow roughly by one point per halving of the frequency: 1 for the seven most frequent
 *   letters (а е и о н р т), 2–3 for the middle, 4–7 for the rare ones, 10 only for ъ;
 * - hand tweaks over the formula: к is 2 with 6 tiles (its frequency is inflated by the -ка/-ик
 *   suffixes), one а less and one more и, у, я (more vowels), щ and э are 7 (hard to place);
 *   ы has one tile, it is rare in base forms of nouns.
 */

// prettier-ignore
export const ALPHABET = [
  'а', 'б', 'в', 'г', 'д', 'е', 'ж', 'з', 'и', 'й', 'к', 'л', 'м', 'н', 'о', 'п',
  'р', 'с', 'т', 'у', 'ф', 'х', 'ц', 'ч', 'ш', 'щ', 'ъ', 'ы', 'ь', 'э', 'ю', 'я',
] as const;

export type Letter = (typeof ALPHABET)[number];

export type LetterInfo = { count: number; value: number; vowel: boolean };

export const LETTERS: Record<Letter, LetterInfo> = {
  а: { count: 10, value: 1, vowel: true },
  б: { count: 2, value: 3, vowel: false },
  в: { count: 3, value: 2, vowel: false },
  г: { count: 2, value: 3, vowel: false },
  д: { count: 3, value: 2, vowel: false },
  е: { count: 8, value: 1, vowel: true },
  ж: { count: 1, value: 4, vowel: false },
  з: { count: 2, value: 3, vowel: false },
  и: { count: 8, value: 1, vowel: true },
  й: { count: 1, value: 5, vowel: false },
  к: { count: 6, value: 2, vowel: false },
  л: { count: 4, value: 2, vowel: false },
  м: { count: 3, value: 2, vowel: false },
  н: { count: 6, value: 1, vowel: false },
  о: { count: 9, value: 1, vowel: true },
  п: { count: 3, value: 2, vowel: false },
  р: { count: 6, value: 1, vowel: false },
  с: { count: 5, value: 2, vowel: false },
  т: { count: 6, value: 1, vowel: false },
  у: { count: 4, value: 2, vowel: true },
  ф: { count: 1, value: 5, vowel: false },
  х: { count: 1, value: 5, vowel: false },
  ц: { count: 1, value: 4, vowel: false },
  ч: { count: 1, value: 4, vowel: false },
  ш: { count: 1, value: 4, vowel: false },
  щ: { count: 1, value: 7, vowel: false },
  ъ: { count: 1, value: 10, vowel: false },
  ы: { count: 1, value: 5, vowel: true },
  ь: { count: 2, value: 3, vowel: false },
  э: { count: 1, value: 7, vowel: true },
  ю: { count: 1, value: 6, vowel: true },
  я: { count: 2, value: 3, vowel: true },
};

export const JOKER_COUNT = 3;

const LETTER_SET: ReadonlySet<string> = new Set(ALPHABET);

export const isLetter = (s: string): s is Letter => LETTER_SET.has(s);

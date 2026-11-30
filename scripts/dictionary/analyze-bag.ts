/**
 * Letter statistics of the dictionary and a tile bag analysis.
 *
 * Usage: node scripts/dictionary/analyze-bag.ts   (needs data/words.tsv from build.ts)
 *
 * 1. Letter frequencies: share of each letter in common words and in all words up to 8 letters
 *    (longer words are rarely played), blended 50/50.
 * 2. A proposed bag: counts proportional to the blend with at least 1 per letter, values from the
 *    log of the inverse frequency. src/game/letters.ts is the hand-tuned result of this proposal.
 * 3. Simulation of fresh 7-tile racks for the current bag (letters.ts), the proposal, the reference
 *    site bag and the classic Эрудит bag: vowel/consonant balance, heavy letters, and the longest
 *    dictionary word that can be made from the rack (the first move on an empty board).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Letter, LetterInfo } from '../../src/game/letters.ts';
import { ALPHABET, isLetter, JOKER_COUNT, LETTERS } from '../../src/game/letters.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORDS = join(ROOT, 'data', 'words.tsv');

const VOWELS = new Set<Letter>(['а', 'е', 'и', 'о', 'у', 'ы', 'э', 'ю', 'я']);
const PROPOSED_LETTERS = 104;
const RACK_SIZE = 7;
const RACKS = 20_000;
const MAX_PLAYED_LENGTH = 8;

type Bag = { jokers: number; letters: Record<Letter, LetterInfo> };

const out = (line = ''): void => {
  process.stdout.write(`${line}\n`);
};

const makeBag = (counts: number[], values: number[], jokers: number): Bag => ({
  jokers,
  letters: Object.fromEntries(
    ALPHABET.map((l, i) => [
      l,
      { count: counts[i] ?? 0, value: values[i] ?? 0, vowel: VOWELS.has(l) },
    ])
  ) as Record<Letter, LetterInfo>,
});

// Order: а б в г д е ж з и й к л м н о п р с т у ф х ц ч ш щ ъ ы ь э ю я
const REFERENCE = makeBag(
  [8, 3, 4, 2, 4, 9, 1, 1, 5, 1, 5, 4, 3, 6, 10, 4, 5, 8, 6, 4, 1, 1, 1, 1, 1, 1, 1, 2, 2, 1, 1, 1],
  [
    1, 3, 2, 2, 2, 1, 3, 3, 1, 5, 2, 2, 2, 1, 1, 2, 1, 1, 1, 2, 5, 5, 4, 4, 4, 10, 10, 4, 4, 5, 5,
    3,
  ],
  2
);
const CLASSIC = makeBag(
  [
    10, 3, 5, 3, 5, 9, 2, 2, 8, 4, 6, 4, 5, 8, 10, 6, 6, 6, 5, 3, 1, 2, 1, 2, 1, 1, 1, 2, 2, 1, 1,
    3,
  ],
  [
    1, 3, 2, 3, 2, 1, 5, 5, 1, 2, 2, 2, 2, 1, 1, 2, 2, 2, 2, 3, 10, 5, 10, 5, 10, 10, 10, 5, 5, 10,
    10, 3,
  ],
  3
);

const readWords = (): { all: string[]; common: string[] } => {
  const all: string[] = [];
  const common: string[] = [];
  for (const line of readFileSync(WORDS, 'utf8').split('\n')) {
    const [word, flag] = line.split('\t');
    if (!word) continue;
    all.push(word);
    if (flag === '1') common.push(word);
  }
  return { all, common };
};

/** Share of each letter among all letters of the given words. */
const letterShares = (words: string[]): Record<Letter, number> => {
  const counts = Object.fromEntries(ALPHABET.map((l) => [l, 0])) as Record<Letter, number>;
  let total = 0;
  for (const word of words) {
    for (const ch of word) {
      if (!isLetter(ch)) continue;
      counts[ch]++;
      total++;
    }
  }
  for (const l of ALPHABET) counts[l] /= total;
  return counts;
};

/** Largest remainder rounding of shares to `total` tiles, every letter at least 1. */
const proposeCounts = (shares: Record<Letter, number>, total: number): number[] => {
  const counts = ALPHABET.map(() => 1);
  let free = new Set<Letter>(ALPHABET);
  // Letters whose fair share is below one tile are pinned to 1; repeat until stable.
  for (;;) {
    const left = total - (ALPHABET.length - free.size);
    const sum = [...free].reduce((s, l) => s + shares[l], 0);
    const pinned = [...free].filter((l) => (shares[l] / sum) * left < 1);
    if (pinned.length === 0) break;
    free = new Set([...free].filter((l) => !pinned.includes(l)));
  }
  const left = total - (ALPHABET.length - free.size);
  const sum = [...free].reduce((s, l) => s + shares[l], 0);
  const exact = ALPHABET.map((l) => (free.has(l) ? (shares[l] / sum) * left : 1));
  exact.forEach((x, i) => (counts[i] = Math.floor(x)));
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  let rest = total - counts.reduce((s, c) => s + c, 0);
  for (const [, i] of order) {
    if (rest-- <= 0) break;
    counts[i] = (counts[i] ?? 0) + 1;
  }
  return counts;
};

/** 1 for letters at ~7% and above, +1 roughly every halving of the frequency, at most 10. */
const proposeValues = (shares: Record<Letter, number>): number[] =>
  ALPHABET.map((l) => Math.min(10, Math.max(1, Math.round(1 + 1.6 * Math.log(0.07 / shares[l])))));

/** Deterministic PRNG so the numbers are reproducible. */
const mulberry32 = (seed: number): (() => number) => {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const JOKER = '*';
type Tile = Letter | typeof JOKER;

/** Sorted-letter keys of all words that fit on a rack. */
const anagramKeys = (words: string[]): Set<string> =>
  new Set(words.filter((w) => w.length <= RACK_SIZE).map((w) => [...w].sort().join('')));

/** Longest word that can be made from the rack (jokers are any letter), 0 if none. */
const longestWord = (rack: Tile[], keys: Set<string>): number => {
  let best = 0;
  const n = rack.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const size = popcount(mask);
    if (size < 2 || size <= best) continue;
    const letters: Letter[] = [];
    let jokers = 0;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const tile = rack[i];
      if (tile === JOKER) jokers++;
      else if (tile) letters.push(tile);
    }
    if (fits(letters, jokers, keys)) best = size;
  }
  return best;
};

const popcount = (x: number): number => {
  let c = 0;
  for (let v = x; v; v &= v - 1) c++;
  return c;
};

const fits = (letters: Letter[], jokers: number, keys: Set<string>): boolean => {
  if (jokers === 0) return keys.has([...letters].sort().join(''));
  return ALPHABET.some((l) => fits([...letters, l], jokers - 1, keys));
};

const takeAt = (pool: Tile[], index: number): Tile => {
  const [tile] = pool.splice(index, 1);
  if (tile === undefined) throw new Error(`no tile at ${index}`);
  return tile;
};

type RackStats = {
  avgLongest: number;
  avgValue: number;
  fewConsonants: number;
  fewVowels: number;
  heavy: number;
  longest: number[];
};

/**
 * Fresh racks from a full bag. `balanced` mimics drawTiles in src/game/bag.ts: while the rack has
 * fewer than 2 vowels (or consonants), counting jokers as either, a drawn tile of the other kind is
 * swapped for a random suitable tile from the bag.
 */
const simulate = (bag: Bag, keys: Set<string>, balanced: boolean): RackStats => {
  const random = mulberry32(42);
  const tiles: Tile[] = ALPHABET.flatMap((l) => Array<Tile>(bag.letters[l].count).fill(l));
  for (let i = 0; i < bag.jokers; i++) tiles.push(JOKER);
  const isVowel = (t: Tile): boolean => t !== JOKER && bag.letters[t].vowel;
  const isConsonant = (t: Tile): boolean => t !== JOKER && !bag.letters[t].vowel;

  const stats: RackStats = {
    avgLongest: 0,
    avgValue: 0,
    fewConsonants: 0,
    fewVowels: 0,
    heavy: 0,
    longest: [],
  };
  for (let r = 0; r < RACKS; r++) {
    const pool = [...tiles];
    const rack: Tile[] = [];
    for (let i = 0; i < RACK_SIZE; i++) rack.push(takeAt(pool, Math.floor(random() * pool.length)));

    if (balanced) {
      const rebalance = (wanted: (t: Tile) => boolean, other: (t: Tile) => boolean): void => {
        const have = (): number => rack.filter((t) => wanted(t) || t === JOKER).length;
        while (have() < 2) {
          const index = rack.findIndex(other);
          const giveBack = rack[index];
          const candidates = pool.flatMap((t, i) => (wanted(t) ? [i] : []));
          const from = candidates[Math.floor(random() * candidates.length)];
          if (giveBack === undefined || from === undefined) return;
          rack[index] = takeAt(pool, from);
          pool.push(giveBack);
        }
      };
      rebalance(isVowel, isConsonant);
      rebalance(isConsonant, isVowel);
    }

    const vowels = rack.filter(isVowel).length;
    const consonants = rack.filter(isConsonant).length;
    if (vowels < 2) stats.fewVowels++;
    if (consonants < 2) stats.fewConsonants++;
    const values = rack.map((t) => (t === JOKER ? 0 : bag.letters[t].value));
    if (values.filter((v) => v >= 5).length >= 2) stats.heavy++;
    stats.avgValue += values.reduce((s, v) => s + v, 0);
    const longest = longestWord(rack, keys);
    stats.longest[longest] = (stats.longest[longest] ?? 0) + 1;
    stats.avgLongest += longest;
  }
  stats.avgValue /= RACKS;
  stats.avgLongest /= RACKS;
  return stats;
};

const pct = (x: number, digits = 1): string => `${(x * 100).toFixed(digits)}%`;

const describeBag = (name: string, bag: Bag, keys: Set<string>): void => {
  const infos = ALPHABET.map((l) => bag.letters[l]);
  const letters = infos.reduce((s, i) => s + i.count, 0);
  const vowels = infos.filter((i) => i.vowel).reduce((s, i) => s + i.count, 0);
  const ones = infos.filter((i) => i.value === 1).reduce((s, i) => s + i.count, 0);
  const heavy = infos.filter((i) => i.value >= 5).reduce((s, i) => s + i.count, 0);
  const points = infos.reduce((s, i) => s + i.count * i.value, 0);
  const valueSpread = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    .map((v) => [v, infos.filter((i) => i.value === v).length] as const)
    .filter(([, n]) => n > 0)
    .map(([v, n]) => `${v}:${n}`)
    .join(' ');

  out(`== ${name}: ${letters} letters + ${bag.jokers} jokers`);
  out(
    `  vowels ${pct(vowels / letters)}, 1-point tiles ${pct(ones / letters)}, tiles worth 5+ ${pct(heavy / letters)}`
  );
  out(
    `  points in bag ${points}, avg tile ${(points / letters).toFixed(2)}, letters per value ${valueSpread}`
  );
  for (const balanced of [false, true]) {
    const s = simulate(bag, keys, balanced);
    const ge = (n: number): number =>
      s.longest.slice(n).reduce((a: number, c) => a + (c ?? 0), 0) / RACKS;
    out(
      `  ${balanced ? 'balanced' : 'random  '}: <2 vowels ${pct(s.fewVowels / RACKS)}, <2 consonants ${pct(s.fewConsonants / RACKS)}, ` +
        `2+ heavy ${pct(s.heavy / RACKS)}, rack value ${s.avgValue.toFixed(1)}`
    );
    out(
      `            longest word avg ${s.avgLongest.toFixed(2)}, ≥4 ${pct(ge(4))}, ≥5 ${pct(ge(5))}, ` +
        `≥6 ${pct(ge(6))}, 7 ${pct(ge(7))}, <3 ${pct(1 - ge(3))}`
    );
  }
};

const main = (): void => {
  const { all, common } = readWords();
  const played = all.filter((w) => w.length <= MAX_PLAYED_LENGTH);
  const commonShares = letterShares(common);
  const playedShares = letterShares(played);
  const shares = Object.fromEntries(
    ALPHABET.map((l) => [l, (commonShares[l] + playedShares[l]) / 2])
  ) as Record<Letter, number>;

  const counts = proposeCounts(shares, PROPOSED_LETTERS);
  const values = proposeValues(shares);
  const proposed = makeBag(counts, values, JOKER_COUNT);
  const current: Bag = { jokers: JOKER_COUNT, letters: LETTERS };

  out(
    `words: ${all.length}, common: ${common.length}, up to ${MAX_PLAYED_LENGTH} letters: ${played.length}`
  );
  out();
  out(
    'letter  common  ≤8 letters  blend  | proposed n/v | letters.ts n/v | reference n/v | classic n/v'
  );
  for (const [i, l] of ALPHABET.entries()) {
    const cells = [
      `${l}${VOWELS.has(l) ? '*' : ' '}`,
      pct(commonShares[l], 2).padStart(7),
      pct(playedShares[l], 2).padStart(10),
      pct(shares[l], 2).padStart(7),
      ` | ${String(counts[i]).padStart(4)} ${String(values[i]).padStart(2)}    `,
      ` | ${String(LETTERS[l].count).padStart(6)} ${String(LETTERS[l].value).padStart(2)}      `,
      ` | ${String(REFERENCE.letters[l].count).padStart(5)} ${String(REFERENCE.letters[l].value).padStart(2)}      `,
      ` | ${String(CLASSIC.letters[l].count).padStart(4)} ${String(CLASSIC.letters[l].value).padStart(2)}`,
    ];
    out(`${cells.join(' ')}`);
  }
  const vowelShare = ALPHABET.filter((l) => VOWELS.has(l)).reduce((s, l) => s + shares[l], 0);
  out(`vowels in words: ${pct(vowelShare)}   (* = vowel)`);
  out();

  const keys = anagramKeys(all);
  out(`simulation: ${RACKS} fresh racks of ${RACK_SIZE} per bag, words from the whole dictionary`);
  out();
  describeBag('letters.ts (current)', current, keys);
  describeBag('proposed (formula)', proposed, keys);
  describeBag('reference site', REFERENCE, keys);
  describeBag('classic Эрудит', CLASSIC, keys);
};

main();

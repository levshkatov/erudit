/**
 * Builds data/words.tsv: the game dictionary of Russian common nouns.
 *
 * Usage: node scripts/dictionary/build.ts
 *
 * Sources are downloaded into data/dictionary-cache/ once and reused (delete a file to refresh it):
 * - Harrix/Russian-Nouns (MIT): nouns from Efremova's dictionary, already without proper names,
 *   with curated pluralia tantum, plus definitions with usage labels (разг.-сниж. etc).
 * - Wiktionary via kaikki.org (CC BY-SA 4.0 / GFDL): Russian noun lemmas with sense tags
 *   (plural-only, abbreviation, vulgar, …). Proper names are a separate part of speech there.
 *   Adds modern words and pluralia tantum missing in Efremova (интернет, выборы, обои).
 * - OpenRussian (CC BY-SA 4.0): nouns ordered by frequency, used for the `common` flag only.
 *
 * Output: one line per word, `word<TAB>common<TAB>known`, sorted. `common` is 1 for well-known, neutral words
 * that are safe to pick as a random start word.
 */
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import {
  isWordShape,
  normalizeWord,
  WORD_MAX_LENGTH,
  WORD_MIN_LENGTH,
} from '../../src/game/words.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE_DIR = join(ROOT, 'data', 'dictionary-cache');
const OUTPUT = join(ROOT, 'data', 'words.tsv');
const DEBUG_OUTPUT = join(ROOT, 'data', 'words-debug.tsv');

const SOURCE_NAMES = ['harrix', 'wiktionary', 'openrussian'] as const;
type SourceName = (typeof SOURCE_NAMES)[number];

const SOURCES: Record<SourceName, { file: string; license: string; url: string }> = {
  harrix: {
    file: 'harrix-russian-nouns-with-definition.txt',
    license: 'MIT',
    url: 'https://raw.githubusercontent.com/Harrix/Russian-Nouns/6f0ae9f0619cf0401c6935b7cbba1165bf4c7f19/dist/russian_nouns_with_definition.txt',
  },
  openrussian: {
    file: 'openrussian-nouns.csv',
    license: 'CC BY-SA 4.0',
    url: 'https://raw.githubusercontent.com/Badestrand/russian-dictionary/50e210c4803237779cb562bc1abcea529066031c/nouns.csv',
  },
  wiktionary: {
    file: 'wiktionary-ru-nouns.jsonl',
    license: 'CC BY-SA 4.0 / GFDL',
    url: 'https://kaikki.org/dictionary/Russian/pos-noun/kaikki.org-dictionary-Russian-by-pos-noun.jsonl',
  },
};

/**
 * `common` = in Harrix (Efremova: no slang or brand-new words), OpenRussian frequency rank up to
 * this cutoff, not offensive. The ranks are noisy, so the cutoff is generous.
 */
const COMMON_MAX_RANK = 10000;

/** Wiktionary senses with these tags don't make the word a regular common noun. */
const NOT_A_WORD_TAGS = new Set([
  'abbreviation',
  'acronym',
  'alt-of',
  'empty-gloss',
  'form-of',
  'initialism',
  'letter',
  'misspelling',
  'name',
  'no-gloss',
]);
/**
 * Wiktionary glosses that don't make a word: spelling variants and inflected forms (чорт, землею),
 * letter names (эн, ша), brands (тойота, жигули), words used only inside idioms (во весь опор).
 */
const NOT_A_WORD_GLOSS = [
  /\b(spelling|form|inflection) of\b/i,
  /\b(Cyrillic|Latin|Roman|Greek|German)([- ]script)? letter\b/i,
  /\bbrand\b/i,
  /\b(only in|in expressions only)\b/i,
];
/** Wiktionary sense tags that keep a word out of `common` (it stays playable): any sense… */
const VULGAR_TAGS = new Set(['vulgar', 'slur', 'taboo']);
/** …or the first sense of an entry (ящик has a derogatory "TV set" sense, it's fine). */
const OFFENSIVE_TAGS = new Set(['offensive', 'derogatory', 'ethnic', 'disapproving']);
/**
 * Efremova: reduced, abusive or contemptuous main sense. Later senses don't count: собака and щенок
 * are also "used as a swear word", but that's not what they mean first.
 */
const OFFENSIVE_DEFINITION = /сниж\.|бранн|презрит|пренебрежит/;
/** Start of the second sense or sub-sense in an Efremova definition: "2)", "2.", "б)". */
const SECOND_SENSE = /\s(?:2\)|2\.|б\))\s/;
/** Nouns that decline like adjectives (красный → красного) need Harrix's manual noun check. */
const ADJECTIVE_ENDING = /(ый|ий|ой|ая|яя|ое|ее|ые|ие)$/;
const ADJECTIVE_GENITIVE = /(ого|его|ой|ей|ых|их)$/;
/** Proper names and brands that slip through as lowercase entries. */
const EXCLUDE = new Set(['волга', 'жигули']);
/** OpenRussian English translations that mark rude words. */
const OFFENSIVE_TRANSLATION =
  /vulgar|obscen|offensive|derogatory|\bfuck|\bshit|\bass\b|\barse\b|\bbitch/i;
/** Rude or touchy words that the sources do not label consistently. Never `common`. */
const NOT_COMMON = new Set([
  'дебил',
  'дурак',
  'дура',
  'идиот',
  'идиотка',
  'кретин',
  'придурок',
  'урод',
  'уродина',
  'ублюдок',
  'сволочь',
  'мразь',
  'тварь',
  'гад',
  'гадина',
  'гнида',
  'падла',
  'шлюха',
  'проститутка',
  'сука',
  'стерва',
  'жопа',
  'задница',
  'говно',
  'дерьмо',
  'педик',
  'жид',
  'хохол',
  'чурка',
  'быдло',
  'харя',
]);

/** Spot-check samples printed after the build. */
const MUST_HAVE = [
  'кот',
  'дом',
  'слон',
  'ножницы',
  'сани',
  'ёж',
  'эрудит',
  'вода',
  'жизнь',
  'щука',
  'объезд',
  'подъезд',
  'горе',
  'добро',
  'выборы',
  'чернила',
  'обои',
  'брюки',
  'очки',
  'сутки',
  'интернет',
  'сайт',
  'мороженое',
  'кафе',
  'пальто',
  'ель',
  'юла',
];
const MUST_NOT = [
  'мария',
  'иван',
  'пётр',
  'москва',
  'россия',
  'париж',
  'афины',
  'жигули',
  'вуз',
  'мгу',
  'кгб',
  'ссср',
  'сша',
  'нато',
  'красный',
  'быстрый',
  'бежать',
  'читать',
  'быстро',
  'кота',
  'собаки',
  'домами',
  'пять',
  'а',
  'жар-птица',
];
const COMMON_MUST_HAVE = [
  'кот',
  'дом',
  'слон',
  'вода',
  'жизнь',
  'щука',
  'подъезд',
  'ножницы',
  'сани',
];
const COMMON_MUST_NOT = ['жопа', 'говно', 'дебил', 'сволочь', 'шлюха', 'жид', 'задница', 'сука'];

type Entry = {
  /** Wiktionary has only abbreviation senses for it (вуз, пгт, млрд). */
  abbreviation: boolean;
  /** Wiktionary declines it like an adjective. */
  adjectival: boolean;
  offensive: boolean;
  /** OpenRussian frequency rank, 1 = most frequent. Only for the frequency-ordered part. */
  rank?: number;
  sources: Set<SourceName>;
};

type WiktionaryEntry = {
  forms?: { form: string; tags?: string[] }[];
  senses?: { glosses?: string[]; tags?: string[] }[];
  word: string;
};

const out = (line = ''): void => {
  process.stdout.write(`${line}\n`);
};

const download = async (name: SourceName): Promise<string> => {
  const { file, url } = SOURCES[name];
  const path = join(CACHE_DIR, file);
  if (existsSync(path)) return path;
  out(`downloading ${name}: ${url}`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
  const partial = `${path}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(partial));
  renameSync(partial, path);
  return path;
};

const readLines = (path: string): AsyncIterable<string> =>
  createInterface({ crlfDelay: Infinity, input: createReadStream(path, 'utf8') });

/** Normalizes a source word; returns undefined when it can't be a game word. */
const toGameWord = (raw: string): string | undefined => {
  // Capitalized entries are proper names, uppercase ones are abbreviations.
  if (raw !== raw.toLowerCase()) return undefined;
  const word = normalizeWord(raw);
  if (!isWordShape(word)) return undefined;
  // Pre-reform spellings (домъ), impossible starts, units and other vowelless abbreviations.
  if (word.endsWith('ъ') || /^[ъьы]/.test(word) || !/[аеиоуыэюя]/.test(word)) return undefined;
  return word;
};

const entries = new Map<string, Entry>();
const entryFor = (word: string): Entry => {
  let entry = entries.get(word);
  if (!entry) {
    entry = { abbreviation: false, adjectival: false, offensive: false, sources: new Set() };
    entries.set(word, entry);
  }
  return entry;
};

/** Harrix: `word: definition` per line. */
const readHarrix = async (path: string): Promise<void> => {
  for await (const line of readLines(path)) {
    const sep = line.indexOf(': ');
    if (sep < 0) continue;
    const word = toGameWord(line.slice(0, sep));
    if (!word) continue;
    const entry = entryFor(word);
    entry.sources.add('harrix');
    const [mainSense = ''] = line.slice(sep + 2).split(SECOND_SENSE);
    if (OFFENSIVE_DEFINITION.test(mainSense)) entry.offensive = true;
  }
};

/** Wiktionary: one JSON object per entry; inflected forms are separate entries tagged form-of. */
const readWiktionary = async (path: string): Promise<void> => {
  const abbreviations = new Set<string>();
  const lemmas = new Set<string>();
  for await (const line of readLines(path)) {
    const { forms = [], senses = [], word: raw } = JSON.parse(line) as WiktionaryEntry;
    const word = toGameWord(raw);
    if (!word) continue;
    const own = senses.filter(({ tags = [] }) => !tags.includes('form-of'));
    for (const [i, { glosses = [], tags = [] }] of own.entries()) {
      const abbreviation = tags.includes('acronym') || tags.includes('initialism');
      if (abbreviation || (tags.includes('abbreviation') && tags.includes('indeclinable'))) {
        abbreviations.add(word);
      }
      if (
        !tags.some((t) => NOT_A_WORD_TAGS.has(t)) &&
        !glosses.some((g) => NOT_A_WORD_GLOSS.some((re) => re.test(g)))
      ) {
        lemmas.add(word);
      }
      if (tags.some((t) => VULGAR_TAGS.has(t) || (i === 0 && OFFENSIVE_TAGS.has(t)))) {
        entryFor(word).offensive = true;
      }
    }
    if (own.length && ADJECTIVE_ENDING.test(word)) {
      const genitive = forms.find(({ tags = [] }) => tags.includes('genitive'));
      if (
        genitive &&
        ADJECTIVE_GENITIVE.test(normalizeWord(genitive.form.replaceAll('\u0301', '')))
      ) {
        entryFor(word).adjectival = true;
      }
    }
  }
  for (const word of lemmas) entryFor(word).sources.add('wiktionary');
  for (const word of abbreviations) if (!lemmas.has(word)) entryFor(word).abbreviation = true;
};

/**
 * OpenRussian: tab-separated with a header. The first ~14k rows are ordered by frequency, the rest
 * alphabetically; ranks are kept only for the frequency-ordered part (detected by sortedness).
 */
const readOpenRussian = async (path: string): Promise<number> => {
  const rows: { offensive: boolean; word: string }[] = [];
  let columns: string[] | undefined;
  for await (const line of readLines(path)) {
    const cells = line.split('\t');
    if (!columns) {
      columns = cells;
      continue;
    }
    const bare = cells[columns.indexOf('bare')] ?? '';
    const translation = cells[columns.indexOf('translations_en')] ?? '';
    rows.push({ offensive: OFFENSIVE_TRANSLATION.test(translation), word: bare });
  }

  const WINDOW = 500;
  let rankedRows = rows.length;
  for (let start = 0; start + WINDOW < rows.length; start += WINDOW) {
    let ordered = 0;
    for (let i = start; i < start + WINDOW; i++) {
      if (normalizeWord(rows[i]?.word ?? '') <= normalizeWord(rows[i + 1]?.word ?? '')) ordered++;
    }
    if (ordered / WINDOW > 0.8) {
      rankedRows = start;
      break;
    }
  }

  for (const [i, row] of rows.entries()) {
    const word = toGameWord(row.word);
    if (!word) continue;
    const entry = entryFor(word);
    entry.sources.add('openrussian');
    if (row.offensive) entry.offensive = true;
    if (i < rankedRows && entry.rank === undefined) entry.rank = i + 1;
  }
  return rankedRows;
};

const VERDICTS = ['ok', 'abbreviation', 'adjectival', 'excluded', 'unconfirmed'] as const;
type Verdict = (typeof VERDICTS)[number];

/**
 * A word is playable when Harrix (a curated noun list) or Wiktionary confirms it as a noun.
 * Wiktionary-only words that decline like adjectives (красный, русский) are rejected: Harrix
 * keeps only the manually checked ones (портной, мороженое). OpenRussian alone confirms nothing:
 * its words without a second source are mostly names, toponyms and abbreviations.
 */
const verdictOf = (word: string, entry: Entry): Verdict => {
  if (EXCLUDE.has(word)) return 'excluded';
  if (entry.abbreviation) return 'abbreviation';
  if (entry.sources.has('harrix')) return 'ok';
  if (!entry.sources.has('wiktionary')) return 'unconfirmed';
  return entry.adjectival ? 'adjectival' : 'ok';
};

const isCommon = (word: string, entry: Entry): boolean =>
  entry.sources.has('harrix') &&
  entry.rank !== undefined &&
  entry.rank <= COMMON_MAX_RANK &&
  !entry.offensive &&
  !NOT_COMMON.has(word);

/**
 * `known` = a word an ordinary player is likely to know; the computer players are limited to these,
 * so they don't win with rare words. Both curated sources (Efremova via Harrix and Wiktionary) must
 * have it, and it must be in the frequency-ordered part of OpenRussian (about 14 500 most used
 * nouns): that drops учуг, суннизм, таганок, рудокоп. Never offensive.
 */
const isKnown = (word: string, entry: Entry): boolean =>
  entry.sources.has('harrix') &&
  entry.sources.has('wiktionary') &&
  entry.rank !== undefined &&
  !entry.offensive &&
  !NOT_COMMON.has(word);

const main = async (): Promise<void> => {
  mkdirSync(CACHE_DIR, { recursive: true });
  const paths = {} as Record<SourceName, string>;
  for (const name of SOURCE_NAMES) paths[name] = await download(name);

  await readHarrix(paths.harrix);
  await readWiktionary(paths.wiktionary);
  const rankedRows = await readOpenRussian(paths.openrussian);

  const verdicts = new Map([...entries].map(([word, entry]) => [word, verdictOf(word, entry)]));
  const words = [...entries.keys()].filter((w) => verdicts.get(w) === 'ok').sort();
  const common = new Set(words.filter((w) => isCommon(w, entryFor(w))));
  const known = new Set(words.filter((w) => isKnown(w, entryFor(w))));
  writeFileSync(
    OUTPUT,
    words.map((w) => `${w}\t${common.has(w) ? 1 : 0}\t${known.has(w) ? 1 : 0}\n`).join('')
  );

  // DICTIONARY_DEBUG=1 also dumps every candidate with its sources, rank and verdict.
  if (process.env.DICTIONARY_DEBUG) {
    const lines = [...entries].map(([w, e]) =>
      [
        w,
        verdicts.get(w),
        [...e.sources].join(','),
        e.rank ?? '',
        e.offensive ? 'offensive' : '',
      ].join('\t')
    );
    writeFileSync(DEBUG_OUTPUT, `${lines.sort().join('\n')}\n`);
  }

  out(`wrote ${OUTPUT}`);
  out();
  out(`total: ${words.length}, common: ${common.size}, known: ${known.size}`);
  out(`openrussian frequency-ordered rows: ${rankedRows}, common rank cutoff: ${COMMON_MAX_RANK}`);
  out();
  out('per source (candidates / in dictionary / only from this source):');
  for (const name of SOURCE_NAMES) {
    const all = [...entries].filter(([, e]) => e.sources.has(name));
    const accepted = all.filter(([w]) => verdicts.get(w) === 'ok');
    const only = accepted.filter(([, e]) => e.sources.size === 1);
    out(
      `  ${name.padEnd(12)} ${all.length} / ${accepted.length} / ${only.length}  (${SOURCES[name].license})`
    );
  }
  out('dropped:');
  for (const verdict of VERDICTS.slice(1)) {
    const dropped = [...verdicts].filter(([, v]) => v === verdict).map(([w]) => w);
    out(
      `  ${verdict.padEnd(12)} ${dropped.length}: ${dropped.slice(0, 10).join(' ')}${dropped.length > 10 ? ' …' : ''}`
    );
  }
  out();
  out('by length (all / common):');
  for (let len = WORD_MIN_LENGTH; len <= WORD_MAX_LENGTH; len++) {
    const all = words.filter((w) => w.length === len).length;
    const com = [...common].filter((w) => w.length === len).length;
    out(`  ${String(len).padStart(2)}: ${String(all).padStart(6)} / ${com}`);
  }
  out();
  out(`common 7-letter words: ${[...common].filter((w) => w.length === 7).length}`);
  out();

  const check = (title: string, sample: string[], expected: boolean, set: Set<string>): void => {
    const wrong = sample.filter((w) => set.has(normalizeWord(w)) !== expected);
    const result = wrong.length ? `, WRONG: ${wrong.join(' ')}` : '';
    out(`${title}: ${sample.length - wrong.length}/${sample.length} ok${result}`);
  };
  const playable = new Set(words);
  check('must be playable', MUST_HAVE, true, playable);
  check('must not be playable', MUST_NOT, false, playable);
  check('must be common', COMMON_MUST_HAVE, true, common);
  check('must not be common', COMMON_MUST_NOT, false, common);
};

await main();

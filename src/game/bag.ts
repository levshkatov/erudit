import type { GameSettings } from '../types/game/settings.ts';
import type { Tile } from '../types/game/state.ts';
import type { Letter } from './letters.ts';
import { ALPHABET, JOKER_COUNT, LETTERS } from './letters.ts';
import type { Random } from './random.ts';
import { randomInt, shuffle } from './random.ts';
import { RACK_SIZE } from './settings.ts';

/** Minimum vowels and consonants a filled rack should have while the bag allows it */
export const MIN_VOWELS = 2;
export const MIN_CONSONANTS = 2;

export const createBag = (settings: GameSettings, rng: Random): Tile[] => {
  const tiles: Tile[] = [];
  let id = 1;
  for (const letter of ALPHABET) {
    for (let i = 0; i < LETTERS[letter].count; i++) tiles.push({ id: id++, joker: false, letter });
  }
  if (settings.jokers) {
    for (let i = 0; i < JOKER_COUNT; i++) tiles.push({ id: id++, joker: true, letter: null });
  }
  return shuffle(tiles, rng);
};

export const isVowelTile = (tile: Tile): boolean =>
  !tile.joker && tile.letter !== null && LETTERS[tile.letter].vowel;

export const isConsonantTile = (tile: Tile): boolean =>
  !tile.joker && tile.letter !== null && !LETTERS[tile.letter].vowel;

export const tileValue = (tile: { joker: boolean; letter: Letter | null }): number =>
  tile.joker || tile.letter === null ? 0 : LETTERS[tile.letter].value;

/**
 * Takes a random tile of the wanted kind from the bag, puts `giveBack` into the bag at a random
 * position. Returns null if the bag has no such tile.
 */
const swapWithBag = (
  bag: Tile[],
  giveBack: Tile,
  wanted: (t: Tile) => boolean,
  rng: Random
): Tile | null => {
  const candidates = bag.flatMap((t, i) => (wanted(t) ? [i] : []));
  if (candidates.length === 0) return null;
  const index = candidates[randomInt(rng, candidates.length)]!;
  const [taken] = bag.splice(index, 1);
  bag.splice(randomInt(rng, bag.length + 1), 0, giveBack);
  return taken!;
};

/**
 * Fills the rack up to RACK_SIZE from the bag (mutates both).
 * Balances only the newly drawn tiles: if the rack ends up with fewer than MIN_VOWELS vowels or
 * MIN_CONSONANTS consonants (jokers count as either), drawn tiles are swapped with suitable tiles
 * from the bag while that is possible.
 */
export const drawTiles = (bag: Tile[], rack: Tile[], rng: Random): Tile[] => {
  const drawn: Tile[] = [];
  while (rack.length + drawn.length < RACK_SIZE && bag.length > 0) drawn.push(bag.pop()!);

  const rebalance = (
    need: number,
    isWanted: (t: Tile) => boolean,
    isOther: (t: Tile) => boolean
  ) => {
    const all = () => [...rack, ...drawn];
    const jokers = () => all().filter((t) => t.joker).length;
    let have = all().filter(isWanted).length + jokers();
    while (have < need) {
      // Give back a drawn tile of the other kind, keeping that kind's own minimum
      const index = drawn.findIndex(isOther);
      if (index === -1) return;
      const taken = swapWithBag(bag, drawn[index]!, isWanted, rng);
      if (!taken) return;
      drawn[index] = taken;
      have++;
    }
  };
  rebalance(MIN_VOWELS, isVowelTile, isConsonantTile);
  rebalance(MIN_CONSONANTS, isConsonantTile, isVowelTile);
  // The consonant pass must not undo the vowel minimum: re-check vowels once more
  rebalance(MIN_VOWELS, isVowelTile, isConsonantTile);

  rack.push(...drawn);
  return drawn;
};

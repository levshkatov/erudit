import { ALPHABET, LETTERS } from '../game/letters.ts';
import type { Random } from '../game/random.ts';
import { checkPlacement } from '../game/rules.ts';
import { RACK_SIZE } from '../game/settings.ts';
import type { BotDecision, BotRequest } from '../types/game/bot.ts';
import { BOT_TIER_BITS } from '../types/game/bot.ts';
import type { Placement, Tile } from '../types/game/state.ts';
import type { BotTile } from './movegen.ts';
import { generateMoves } from './movegen.ts';
import type { Trie } from './trie.ts';
import { letterIndex } from './trie.ts';

const MAX_MOVES = 20_000;

type Candidate = {
  jokers: number;
  leave: Tile[];
  placements: Placement[];
  score: number;
  tiles: number;
};

/** Maps generated letters to concrete rack tiles (regular tiles first, jokers for the rest) */
const toPlacements = (
  tiles: BotTile[],
  rack: Tile[]
): { leave: Tile[]; placements: Placement[] } => {
  const free = [...rack];
  const placements = tiles.map((t) => {
    const letter = ALPHABET[t.letter]!;
    const index = free.findIndex((r) => (t.joker ? r.joker : !r.joker && r.letter === letter));
    const [tile] = free.splice(index, 1);
    return t.joker
      ? { col: t.col, letter, row: t.row, tileId: tile!.id }
      : { col: t.col, row: t.row, tileId: tile!.id };
  });
  return { leave: free, placements };
};

/**
 * How good the tiles left in the rack are for the next moves (hard bot only): a joker is worth
 * keeping, heavy letters and duplicates are not, about 40% vowels is the best mix.
 */
export const leaveValue = (leave: Tile[]): number => {
  let value = 0;
  let vowels = 0;
  const seen = new Map<string, number>();
  for (const t of leave) {
    if (t.joker || !t.letter) {
      value += 8;
      continue;
    }
    const info = LETTERS[t.letter];
    if (info.vowel) vowels++;
    if (info.value >= 5) value -= info.value * 0.7;
    if (t.letter === 'ъ') value -= 5;
    seen.set(t.letter, (seen.get(t.letter) ?? 0) + 1);
  }
  for (const count of seen.values()) if (count > 1) value -= (count - 1) * 3;
  const letters = leave.filter((t) => !t.joker).length;
  value -= Math.abs(vowels - letters * 0.42) * 2.5;
  return value;
};

const pickIn = <T>(items: T[], from: number, to: number, rng: Random): T => {
  const start = Math.floor(items.length * from);
  const end = Math.max(start + 1, Math.floor(items.length * to));
  return items[Math.min(items.length - 1, start + Math.floor(rng() * (end - start)))]!;
};

/** Tiles to give back when there is no good move: everything except jokers and good letters */
const exchangeIds = (rack: Tile[], bagCount: number): number[] => {
  const keep = new Set<number>();
  const kept = new Set<string>();
  for (const t of rack) {
    if (t.joker) keep.add(t.id);
    else if (t.letter && LETTERS[t.letter].value === 1 && !kept.has(t.letter) && kept.size < 2) {
      keep.add(t.id);
      kept.add(t.letter);
    }
  }
  return rack
    .filter((t) => !keep.has(t.id))
    .map((t) => t.id)
    .slice(0, bagCount);
};

export const decide = (req: BotRequest, trie: Trie, rng: Random): BotDecision => {
  const letters = Array<number>(ALPHABET.length).fill(0);
  let jokers = 0;
  for (const t of req.rack) {
    if (t.joker) jokers++;
    else if (t.letter) letters[letterIndex(t.letter)]!++;
  }
  const generated = generateMoves(
    req.board,
    trie,
    { jokers, letters },
    {
      deadline: Date.now() + req.timeLimitMs,
      mask: BOT_TIER_BITS[req.level],
      maxMoves: MAX_MOVES,
      mode: req.settings.mode,
    }
  );

  const played = new Set(req.played);
  const candidates: Candidate[] = [];
  for (const tiles of generated) {
    const { leave, placements } = toPlacements(tiles, req.rack);
    try {
      const check = checkPlacement(req.board, placements, req.rack, req.settings, played);
      candidates.push({
        jokers: tiles.filter((t) => t.joker).length,
        leave,
        placements,
        score: check.score,
        tiles: tiles.length,
      });
    } catch {
      // the engine is the judge: skip anything it rejects
    }
  }

  const fallback = (): BotDecision => {
    const ids = exchangeIds(req.rack, req.bagCount);
    return ids.length > 0 ? { tileIds: ids, type: 'exchange' } : { type: 'pass' };
  };
  if (candidates.length === 0) return fallback();
  const place = (c: Candidate): BotDecision => ({ placements: c.placements, type: 'place' });

  if (req.level === 'easy') {
    // Weak on purpose: no jokers if possible, a random move from the lower half by score
    const pool = candidates.filter((c) => c.jokers === 0);
    const list = (pool.length ? pool : candidates).sort((a, b) => a.score - b.score);
    return place(pickIn(list, 0.1, 0.5, rng));
  }

  if (req.level === 'medium') {
    // Decent but not greedy: around the 65..85th percentile, jokers only for a good score
    const sorted = candidates
      .map((c) => ({ c, value: c.score - (c.jokers > 0 && c.score < 25 ? 10 : 0) }))
      .sort((a, b) => a.value - b.value);
    return place(pickIn(sorted, 0.65, 0.85, rng).c);
  }

  // Hard: best score plus the value of the tiles left; leaves don't matter once the bag is empty
  const endgame = req.bagCount === 0;
  let best: Candidate | null = null;
  let bestValue = -Infinity;
  for (const c of candidates) {
    const value = c.score + (endgame ? 0 : leaveValue(c.leave));
    if (value > bestValue) {
      best = c;
      bestValue = value;
    }
  }
  // A poor move with a bad rack: exchange instead, while the bag allows a full exchange
  if (bestValue < 6 && best!.score < 10 && req.bagCount >= RACK_SIZE) return fallback();
  return place(best!);
};

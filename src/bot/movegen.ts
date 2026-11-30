import { CENTER } from '../game/board.ts';
import { ALPHABET } from '../game/letters.ts';
import type { GameMode } from '../types/game/settings.ts';
import type { Board } from '../types/game/state.ts';
import { BOARD_SIZE } from '../types/game/state.ts';
import type { Trie } from './trie.ts';
import { letterIndex } from './trie.ts';

const LETTERS = ALPHABET.length;
const ALL = 0xffffffff >>> 0;

/** A tile the bot wants to place: letter index, joker or not */
export type BotTile = { col: number; joker: boolean; letter: number; row: number };

export type RackCounts = { jokers: number; letters: number[] };

export type GenerateOptions = {
  /** Stop when the time is up (Date.now() value) */
  deadline: number;
  /** Bot level bit: which words the bot may form */
  mask: number;
  /** Stop after this many moves */
  maxMoves: number;
  mode: GameMode;
};

type Grid = number[][];

const toGrid = (board: Board): Grid =>
  board.map((row) => row.map((t) => (t ? letterIndex(t.letter) : -1)));

const transpose = (g: Grid): Grid => g[0]!.map((_, c) => g.map((row) => row[c]!));

class Stop extends Error {}

/**
 * Generates straight-line moves (Appel & Jacobson, "The World's Fastest Scrabble Program") for one
 * direction: rows of `grid`. Vertical moves are found by running it on the transposed grid.
 * Every formed word, including the cross words of placed tiles, is in the trie for `mask`.
 */
const generateRows = (
  grid: Grid,
  trie: Trie,
  rack: RackCounts,
  opts: GenerateOptions,
  emit: (tiles: BotTile[]) => void,
  boardEmpty: boolean
): void => {
  const N = BOARD_SIZE;
  const at = (r: number, c: number) => (r >= 0 && r < N && c >= 0 && c < N ? grid[r]![c]! : -1);
  let steps = 0;
  const tick = () => {
    if (++steps % 2048 === 0 && Date.now() > opts.deadline) throw new Stop();
  };

  // Cross checks: letters allowed in an empty cell by the vertical word it would form
  const cross: number[][] = Array.from({ length: N }, () => Array<number>(N).fill(ALL));
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (at(r, c) >= 0) continue;
      if (at(r - 1, c) < 0 && at(r + 1, c) < 0) continue;
      const up: number[] = [];
      for (let rr = r - 1; at(rr, c) >= 0; rr--) up.unshift(at(rr, c));
      const down: number[] = [];
      for (let rr = r + 1; at(rr, c) >= 0; rr++) down.push(at(rr, c));
      const prefix = trie.walk(up);
      let mask = 0;
      if (prefix >= 0) {
        for (let l = 0; l < LETTERS; l++) {
          const child = trie.child(prefix, l);
          if (child === 0) continue;
          const end = trie.walk(down, child);
          if (end >= 0 && trie.isWord(end, opts.mask)) mask |= 1 << l;
        }
      }
      cross[r]![c] = mask >>> 0;
    }
  }

  const isAnchor = (r: number, c: number) =>
    at(r, c) < 0 &&
    (boardEmpty
      ? r === CENTER.row && c === CENTER.col
      : at(r - 1, c) >= 0 || at(r + 1, c) >= 0 || at(r, c - 1) >= 0 || at(r, c + 1) >= 0);

  const counts = rack.letters;
  let jokers = rack.jokers;
  const placed: BotTile[] = [];

  for (let r = 0; r < N; r++) {
    for (let anchor = 0; anchor < N; anchor++) {
      if (!isAnchor(r, anchor)) continue;

      const extend = (node: number, c: number, usedExisting: boolean) => {
        tick();
        const existing = at(r, c);
        if (c < N && existing >= 0) {
          const child = trie.child(node, existing);
          if (child) extend(child, c + 1, true);
          return;
        }
        if (c > anchor && placed.length > 0 && trie.isWord(node, opts.mask)) {
          // Crossword: the word must cross or extend what is on the board
          if (opts.mode === 'normal' || usedExisting || boardEmpty) emit([...placed]);
        }
        if (c >= N) return;
        const allowed = cross[r]![c]!;
        for (let l = 0; l < LETTERS; l++) {
          if (!(allowed & (1 << l))) continue;
          const child = trie.child(node, l);
          if (!child) continue;
          if (counts[l]! > 0) {
            counts[l]!--;
            placed.push({ col: c, joker: false, letter: l, row: r });
            extend(child, c + 1, usedExisting);
            placed.pop();
            counts[l]!++;
          }
          if (jokers > 0) {
            jokers--;
            placed.push({ col: c, joker: true, letter: l, row: r });
            extend(child, c + 1, usedExisting);
            placed.pop();
            jokers++;
          }
        }
      };

      if (at(r, anchor - 1) >= 0) {
        // Tiles to the left of the anchor are fixed: the word starts with them
        let start = anchor - 1;
        while (at(r, start - 1) >= 0) start--;
        const prefix: number[] = [];
        for (let c = start; c < anchor; c++) prefix.push(at(r, c));
        const node = trie.walk(prefix);
        if (node >= 0) extend(node, anchor, true);
        continue;
      }

      // Left part: empty non-anchor cells left of the anchor (their cross check is "any")
      let limit = 0;
      for (let c = anchor - 1; c >= 0 && at(r, c) < 0 && !isAnchor(r, c); c--) limit++;
      const left: number[] = [];
      const leftJoker: boolean[] = [];
      const leftPart = (node: number, room: number) => {
        tick();
        const start = anchor - left.length;
        left.forEach((l, i) =>
          placed.push({ col: start + i, joker: leftJoker[i]!, letter: l, row: r })
        );
        extend(node, anchor, false);
        placed.length -= left.length;
        if (room === 0) return;
        for (let l = 0; l < LETTERS; l++) {
          const child = trie.child(node, l);
          if (!child) continue;
          if (counts[l]! > 0) {
            counts[l]!--;
            left.push(l);
            leftJoker.push(false);
            leftPart(child, room - 1);
            left.pop();
            leftJoker.pop();
            counts[l]!++;
          }
          if (jokers > 0) {
            jokers--;
            left.push(l);
            leftJoker.push(true);
            leftPart(child, room - 1);
            left.pop();
            leftJoker.pop();
            jokers++;
          }
        }
      };
      leftPart(0, limit);
    }
  }
};

/**
 * All straight-line moves of the rack on the board whose words (main and cross) are in the trie
 * for the bot's level. Stops early on the deadline or the move limit; returns what it found.
 */
export const generateMoves = (
  board: Board,
  trie: Trie,
  rack: RackCounts,
  opts: GenerateOptions
): BotTile[][] => {
  const grid = toGrid(board);
  const boardEmpty = grid.every((row) => row.every((l) => l < 0));
  const seen = new Set<string>();
  const moves: BotTile[][] = [];
  const emit = (tiles: BotTile[]) => {
    const key = tiles
      .map((t) => `${t.row},${t.col},${t.letter},${t.joker ? 1 : 0}`)
      .sort()
      .join(';');
    if (seen.has(key)) return;
    seen.add(key);
    moves.push(tiles);
    if (moves.length >= opts.maxMoves) throw new Stop();
  };
  const rackCopy = (): RackCounts => ({ jokers: rack.jokers, letters: [...rack.letters] });

  try {
    generateRows(grid, trie, rackCopy(), opts, emit, boardEmpty);
    generateRows(
      transpose(grid),
      trie,
      rackCopy(),
      opts,
      (tiles) => emit(tiles.map((t) => ({ ...t, col: t.row, row: t.col }))),
      boardEmpty
    );
  } catch (err) {
    if (!(err instanceof Stop)) throw err;
  }
  return moves;
};

import type { GameSettings } from '../types/game/settings.ts';
import type { Board, BoardTile, Cell, Move, Placement, Tile } from '../types/game/state.ts';
import type { PlacementCheck } from '../types/game/view.ts';
import { cellKey, CENTER, inBounds, isBoardEmpty, premiumAt, sameCell, tileAt } from './board.ts';
import { fail } from './errors.ts';
import type { Letter } from './letters.ts';
import { isLetter, LETTERS } from './letters.ts';
import { RACK_SIZE } from './settings.ts';

type Direction = 'horizontal' | 'vertical';

const step = (cell: Cell, dir: Direction, delta: number): Cell =>
  dir === 'horizontal'
    ? { col: cell.col + delta, row: cell.row }
    : { col: cell.col, row: cell.row + delta };

/** Maximal run of occupied cells through `cell` along `dir` */
const runThrough = (board: Board, cell: Cell, dir: Direction): Cell[] => {
  let start = cell;
  while (inBounds(step(start, dir, -1)) && tileAt(board, step(start, dir, -1))) {
    start = step(start, dir, -1);
  }
  const run: Cell[] = [];
  for (let c = start; inBounds(c) && tileAt(board, c); c = step(c, dir, 1)) run.push(c);
  return run;
};

const NEIGHBOURS = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
] as const;

/** Resolves placements against the player's rack into board tiles; throws on invalid input */
const resolveTiles = (board: Board, placements: Placement[], rack: Tile[]): BoardTile[] => {
  if (placements.length === 0) fail('empty', 'Поставьте хотя бы одну фишку');
  if (placements.length > RACK_SIZE) fail('too_many', 'Слишком много фишек');

  const seenTiles = new Set<number>();
  const seenCells = new Set<string>();
  return placements.map((p) => {
    if (!Number.isInteger(p.row) || !Number.isInteger(p.col) || !inBounds(p)) {
      fail('bounds', 'Фишка за пределами доски');
    }
    if (tileAt(board, p)) fail('occupied', 'Клетка уже занята');
    const key = `${p.row}:${p.col}`;
    if (seenCells.has(key)) fail('duplicate_cell', 'Две фишки в одной клетке');
    seenCells.add(key);
    if (seenTiles.has(p.tileId)) fail('duplicate_tile', 'Фишка использована дважды');
    seenTiles.add(p.tileId);

    const tile = rack.find((t) => t.id === p.tileId);
    if (!tile) fail('not_in_rack', 'Этой фишки нет в руке');
    if (tile!.joker) {
      if (!p.letter || !isLetter(p.letter)) fail('joker_letter', 'Выберите букву для пустой фишки');
      return { id: tile!.id, joker: true, letter: p.letter as Letter };
    }
    return { id: tile!.id, joker: false, letter: tile!.letter! };
  });
};

const scoreWord = (
  board: Board,
  cells: Cell[],
  placed: Cell[],
  bonuses: boolean
): { letters: Letter[]; score: number } => {
  let sum = 0;
  let wordMultiplier = 1;
  const letters: Letter[] = [];
  for (const cell of cells) {
    const tile = tileAt(board, cell)!;
    letters.push(tile.letter);
    let value = tile.joker ? 0 : LETTERS[tile.letter].value;
    // Premium squares count only for tiles placed in this move
    if (placed.some((p) => sameCell(p, cell))) {
      const premium = premiumAt(cell, bonuses);
      if (premium === 'dl') value *= 2;
      if (premium === 'tl') value *= 3;
      if (premium === 'dw') wordMultiplier *= 2;
      if (premium === 'tw') wordMultiplier *= 3;
    }
    sum += value;
  }
  return { letters, score: sum * wordMultiplier };
};

const sameCellIn = (cells: Cell[], cell: Cell): boolean => cells.some((c) => sameCell(c, cell));

/** Crossword: one straight line that crosses or extends what is already on the board */
const crosswordRuns = (board: Board, next: Board, cells: Cell[]): Cell[][] => {
  const sameRow = cells.every((c) => c.row === cells[0]!.row);
  const sameCol = cells.every((c) => c.col === cells[0]!.col);
  if (!sameRow && !sameCol) {
    fail('line', 'В «Кроссворде» все фишки хода ставятся в одну линию');
  }

  // Direction of the main word. For a single tile: the longer run (horizontal on a tie).
  let dir: Direction;
  if (cells.length > 1) dir = sameRow ? 'horizontal' : 'vertical';
  else {
    const h = runThrough(next, cells[0]!, 'horizontal').length;
    const v = runThrough(next, cells[0]!, 'vertical').length;
    dir = v > h ? 'vertical' : 'horizontal';
  }

  // No gaps between placed tiles (existing tiles may fill them)
  const main = runThrough(next, cells[0]!, dir);
  if (!cells.every((c) => sameCellIn(main, c))) {
    fail('gap', 'Между фишками не должно быть пустых клеток');
  }
  if (main.length < 2) fail('short', 'Слово должно быть не короче двух букв');

  if (isBoardEmpty(board)) {
    if (!sameCellIn(cells, CENTER)) fail('center', 'Первое слово должно пройти через центр');
  } else if (main.every((c) => sameCellIn(cells, c))) {
    // The word only touches others from the side: crosswords don't allow that
    fail('cross', 'В «Кроссворде» слово должно пересекать или продолжать уже выложенное');
  }

  const cross: Direction = dir === 'horizontal' ? 'vertical' : 'horizontal';
  const runs = [main];
  for (const c of cells) {
    const run = runThrough(next, c, cross);
    if (run.length >= 2) runs.push(run);
  }
  return runs;
};

/**
 * Normal: tiles may go to several places at once. Every new tile must be connected to the tiles
 * already on the board (orthogonally, through occupied cells), and every touch forms a word that
 * counts: all horizontal and vertical runs through new tiles.
 */
const normalRuns = (board: Board, next: Board, cells: Cell[]): Cell[][] => {
  const first = isBoardEmpty(board);
  if (first && !sameCellIn(cells, CENTER)) fail('center', 'Первое слово должно пройти через центр');

  // Flood fill from the existing tiles (or from the center on the first move)
  const seeds: Cell[] = first
    ? [CENTER]
    : board.flatMap((row, r) => row.flatMap((t, c) => (t ? [{ col: c, row: r }] : [])));
  const seen = new Set(seeds.map(cellKey));
  const queue = [...seeds];
  while (queue.length) {
    const cur = queue.pop()!;
    for (const [dr, dc] of NEIGHBOURS) {
      const n = { col: cur.col + dc, row: cur.row + dr };
      if (inBounds(n) && tileAt(next, n) && !seen.has(cellKey(n))) {
        seen.add(cellKey(n));
        queue.push(n);
      }
    }
  }
  if (!cells.every((c) => seen.has(cellKey(c)))) {
    fail('detached', 'Каждая фишка должна примыкать к словам на доске (по диагонали нельзя)');
  }

  const runs = new Map<string, Cell[]>();
  for (const c of cells) {
    for (const dir of ['horizontal', 'vertical'] as const) {
      const run = runThrough(next, c, dir);
      if (run.length >= 2) runs.set(`${dir}:${cellKey(run[0]!)}`, run);
    }
  }
  if (runs.size === 0) fail('short', 'Слово должно быть не короче двух букв');
  return [...runs.values()];
};

/** Words already played in the game (the start word and the words of every move) */
export const playedWords = (moves: Move[], startWord: string | null): Set<string> => {
  const words = new Set<string>(startWord ? [startWord] : []);
  for (const m of moves) for (const w of m.words) words.add(w.word);
  return words;
};

/**
 * Checks geometry and computes the words and score of a move. Does not check the dictionary.
 * Used by the server to validate and by the client to preview the score.
 * Words are always read straight (left to right, top to bottom): no diagonals, no bends.
 * A word played in an earlier move can't be played again (the same word twice in one move is ok).
 */
export const checkPlacement = (
  board: Board,
  placements: Placement[],
  rack: Tile[],
  settings: Pick<GameSettings, 'allTilesBonus' | 'bonuses' | 'mode'>,
  played: ReadonlySet<string> = new Set()
): PlacementCheck => {
  const tiles = resolveTiles(board, placements, rack);
  const cells: Cell[] = placements.map(({ col, row }) => ({ col, row }));
  const next: Board = board.map((row) => [...row]);
  cells.forEach((c, i) => (next[c.row]![c.col] = tiles[i]!));

  const runs =
    settings.mode === 'crossword'
      ? crosswordRuns(board, next, cells)
      : normalRuns(board, next, cells);

  const words = runs.map((run) => {
    const { letters, score } = scoreWord(next, run, cells, settings.bonuses);
    return { cells: run, letters, score, word: letters.join('') };
  });
  const repeated = words.find((w) => played.has(w.word));
  if (repeated) fail('repeat', `Слово «${repeated.word.toUpperCase()}» уже было в этой партии`);
  const allTiles = placements.length === RACK_SIZE ? settings.allTilesBonus : 0;
  return { cells, score: words.reduce((s, w) => s + w.score, 0) + allTiles, words };
};

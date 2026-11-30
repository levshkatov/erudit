import type { Board, BoardTile, Cell } from '../types/game/state.ts';
import { BOARD_SIZE } from '../types/game/state.ts';

export const PREMIUMS = ['dl', 'tl', 'dw', 'tw'] as const;
/** dl/tl: letter x2/x3, dw/tw: word x2/x3 */
export type Premium = (typeof PREMIUMS)[number];

export const CENTER: Cell = { col: 7, row: 7 };

/** Premium squares of the top-left quadrant (rows/cols 0..7), mirrored to the whole board */
const QUADRANT: Record<Premium, [number, number][]> = {
  dl: [
    [0, 3],
    [2, 6],
    [3, 0],
    [3, 7],
    [6, 2],
    [6, 6],
    [7, 3],
  ],
  dw: [
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
  ],
  tl: [
    [1, 5],
    [5, 1],
    [5, 5],
  ],
  tw: [
    [0, 0],
    [0, 7],
    [7, 0],
  ],
};

const buildLayout = (): (Premium | null)[][] => {
  const layout: (Premium | null)[][] = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null)
  );
  const last = BOARD_SIZE - 1;
  for (const premium of PREMIUMS) {
    for (const [row, col] of QUADRANT[premium]) {
      for (const [r, c] of [
        [row, col],
        [row, last - col],
        [last - row, col],
        [last - row, last - col],
      ] as const) {
        layout[r]![c] = premium;
      }
    }
  }
  return layout;
};

export const PREMIUM_LAYOUT: readonly (readonly (Premium | null)[])[] = buildLayout();

export const premiumAt = (cell: Cell, bonuses: boolean): Premium | null =>
  bonuses ? (PREMIUM_LAYOUT[cell.row]?.[cell.col] ?? null) : null;

export const createBoard = (): Board =>
  Array.from({ length: BOARD_SIZE }, () => Array.from({ length: BOARD_SIZE }, () => null));

export const inBounds = ({ col, row }: Cell): boolean =>
  row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;

export const tileAt = (board: Board, { col, row }: Cell): BoardTile | null =>
  board[row]?.[col] ?? null;

export const isBoardEmpty = (board: Board): boolean => board.every((row) => row.every((t) => !t));

export const cellKey = ({ col, row }: Cell): string => `${row}:${col}`;

export const sameCell = (a: Cell, b: Cell): boolean => a.row === b.row && a.col === b.col;

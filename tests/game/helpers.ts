import { createGame, joinGame, startGame } from '../../src/game/game.ts';
import type { Ctx } from '../../src/game/game.ts';
import type { Letter } from '../../src/game/letters.ts';
import { seededRandom } from '../../src/game/random.ts';
import type { GameSettings } from '../../src/types/game/settings.ts';
import type { Board, GameState, Placement, Tile } from '../../src/types/game/state.ts';

export const WORDS = new Set([
  'кот',
  'кит',
  'тир',
  'ток',
  'рок',
  'око',
  'ко',
  'от',
  'то',
  'сон',
  'нос',
  'трактор',
]);

export const ctx = (overrides: Partial<Ctx> = {}): Ctx => ({
  isWord: (w) => WORDS.has(w),
  now: 1_000_000,
  rng: seededRandom(42),
  ...overrides,
});

let nextTileId = 10_000;
export const tiles = (letters: string): Tile[] =>
  [...letters].map((ch) =>
    ch === '*'
      ? { id: nextTileId++, joker: true, letter: null }
      : { id: nextTileId++, joker: false, letter: ch as Letter }
  );

/** Two-player game that has started; host is p1 and moves first */
export const startedGame = (settings: Partial<GameSettings> = {}): GameState => {
  const state = createGame({ hostName: 'Аня', id: 'test01', now: 0, settings, userId: 'u1' });
  joinGame(state, 'u2', 'Боря');
  startGame(state, 'u1', { ...ctx(), startWords: ['трактор'] });
  state.currentPlayer = 0;
  return state;
};

export const setRack = (state: GameState, playerIndex: number, letters: string): Tile[] => {
  const rack = tiles(letters);
  state.players[playerIndex]!.rack = rack;
  return rack;
};

/** Places a word from the given rack tiles starting at (row, col) */
export const word = (
  rack: Tile[],
  text: string,
  row: number,
  col: number,
  dir: 'h' | 'v' = 'h'
): Placement[] => {
  const used = new Set<number>();
  return [...text].map((ch, i) => {
    const tile =
      rack.find((t) => !used.has(t.id) && !t.joker && t.letter === ch) ??
      rack.find((t) => !used.has(t.id) && t.joker)!;
    used.add(tile.id);
    return {
      col: dir === 'h' ? col + i : col,
      letter: tile.joker ? (ch as Letter) : undefined,
      row: dir === 'h' ? row : row + i,
      tileId: tile.id,
    };
  });
};

export const boardWord = (
  board: Board,
  row: number,
  col: number,
  length: number,
  dir: 'h' | 'v' = 'h'
) =>
  Array.from(
    { length },
    (_, i) => board[dir === 'h' ? row : row + i]![dir === 'h' ? col + i : col]?.letter ?? '.'
  ).join('');

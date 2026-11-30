export const GAME_MODES = ['normal', 'crossword'] as const;
/**
 * normal: tiles may go to several places in one move, words may touch side by side, every touch
 * forms a word that must be valid and counts.
 * crossword: one straight word per move that crosses or extends the words on the board; side
 * touches it makes are words that must be valid and count.
 */
export type GameMode = (typeof GAME_MODES)[number];

export const ALL_TILES_BONUSES = [0, 15] as const;
export type AllTilesBonus = (typeof ALL_TILES_BONUSES)[number];

export type GameSettings = {
  /** Bonus points for placing all 7 rack tiles in one move (0 = off) */
  allTilesBonus: AllTilesBonus;
  /** Premium squares (letter/word multipliers) on the board */
  bonuses: boolean;
  jokers: boolean;
  mode: GameMode;
  /** A random 6 or 7-letter word is placed in the center before the first move */
  startWord: boolean;
  /** Seconds per turn, null = no limit */
  turnSeconds: number | null;
};

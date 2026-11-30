import type { GameSettings } from './settings.ts';
import type { Board, Placement, Tile } from './state.ts';

export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export const BOT_LEVEL_NAMES: Record<BotLevel, string> = {
  easy: 'лёгкий',
  hard: 'сложный',
  medium: 'средний',
};

/** Bit of a word's tier mask: which bot levels may play the word */
export const BOT_TIER_BITS: Record<BotLevel, number> = { easy: 1, hard: 4, medium: 2 };

/** A dictionary word for the bots with the levels allowed to use it (bit mask) */
export type BotWord = [word: string, tiers: number];

export type BotRequest = {
  bagCount: number;
  board: Board;
  level: BotLevel;
  /** Words already played in the game: they can't be played again */
  played: string[];
  rack: Tile[];
  settings: Pick<GameSettings, 'allTilesBonus' | 'bonuses' | 'mode'>;
  /** Time budget for the search, ms */
  timeLimitMs: number;
};

export type BotDecision =
  | { placements: Placement[]; type: 'place' }
  | { tileIds: number[]; type: 'exchange' }
  | { type: 'pass' };

import type { GameSettings } from '../types/game/settings.ts';
import { ALL_TILES_BONUSES, GAME_MODES } from '../types/game/settings.ts';

export const RACK_SIZE = 7;
export const MAX_PLAYERS = 2;
export const MIN_PLAYERS = 2;
export const VOTE_SECONDS = 30;
/** The random start word in the center has 6 or 7 letters */
export const START_WORD_LENGTHS: readonly number[] = [6, 7];
/** Rejected votes allowed per turn, so a player can't stall the game */
export const MAX_VOTES_PER_TURN = 2;

export const TURN_SECONDS_MIN = 10;
export const TURN_SECONDS_MAX = 600;

/**
 * Turn timer steps for the slider: 10..60 s every 5 s, then 1..10 min every 30 s.
 * Lets both 20 s and 8:30 be set with a couple of taps.
 */
export const TURN_SECONDS_STEPS: readonly number[] = [
  ...Array.from({ length: 11 }, (_, i) => 10 + i * 5),
  ...Array.from({ length: 18 }, (_, i) => 90 + i * 30),
];

export const TURN_SECONDS_PRESETS: readonly number[] = [30, 60, 120, 300];

export const DEFAULT_SETTINGS: GameSettings = {
  allTilesBonus: 15,
  bonuses: true,
  jokers: true,
  mode: 'crossword',
  startWord: false,
  turnSeconds: null,
};

/** Validates untrusted settings, filling missing fields from the current ones */
export const normalizeSettings = (
  raw: unknown,
  base: GameSettings = DEFAULT_SETTINGS
): GameSettings => {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pick = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback;
  const bool = (value: unknown, fallback: boolean): boolean =>
    typeof value === 'boolean' ? value : fallback;

  let turnSeconds = base.turnSeconds;
  if (input['turnSeconds'] === null) turnSeconds = null;
  else if (typeof input['turnSeconds'] === 'number' && Number.isFinite(input['turnSeconds'])) {
    turnSeconds = Math.min(
      TURN_SECONDS_MAX,
      Math.max(TURN_SECONDS_MIN, Math.round(input['turnSeconds']))
    );
  }

  return {
    allTilesBonus: pick(input['allTilesBonus'], ALL_TILES_BONUSES, base.allTilesBonus),
    bonuses: bool(input['bonuses'], base.bonuses),
    jokers: bool(input['jokers'], base.jokers),
    mode: pick(input['mode'], GAME_MODES, base.mode),
    startWord: bool(input['startWord'], base.startWord),
    turnSeconds,
  };
};

/** 20 -> "20 с", 90 -> "1:30", 600 -> "10 мин", null -> "Без лимита" */
export const formatTurnSeconds = (seconds: number | null): string => {
  if (seconds === null) return 'Без лимита';
  if (seconds < 60) return `${seconds} с`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return sec === 0 ? `${min} мин` : `${min}:${String(sec).padStart(2, '0')}`;
};

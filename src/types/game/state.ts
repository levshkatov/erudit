import type { Letter } from '../../game/letters.ts';
import type { BotLevel } from './bot.ts';
import type { GameSettings } from './settings.ts';

export const BOARD_SIZE = 15;

/** Tile in a rack or in the bag. A joker has no letter until it is placed. */
export type Tile = {
  id: number;
  joker: boolean;
  letter: Letter | null;
};

/** Tile lying on the board. A joker gets the letter chosen by the player. */
export type BoardTile = {
  id: number;
  joker: boolean;
  letter: Letter;
};

export type Board = (BoardTile | null)[][];

export type Cell = { col: number; row: number };

/** One tile the player wants to put on the board */
export type Placement = Cell & {
  /** Letter for a joker; ignored for regular tiles */
  letter?: Letter;
  tileId: number;
};

export type Player = {
  /** Computer player level, null/undefined for a human */
  bot?: BotLevel | null;
  id: string;
  name: string;
  rack: Tile[];
  score: number;
  surrendered: boolean;
  /** Browser identity (uid cookie) of this player */
  userId: string;
};

export const GAME_STATUSES = ['lobby', 'playing', 'finished'] as const;
export type GameStatus = (typeof GAME_STATUSES)[number];

export const MOVE_TYPES = ['place', 'exchange', 'pass', 'timeout', 'surrender'] as const;
export type MoveType = (typeof MOVE_TYPES)[number];

export type MoveWord = { score: number; word: string };

export type Move = {
  /** Cells placed in this move, for highlighting */
  cells: Cell[];
  /** Number of exchanged tiles */
  exchanged: number;
  playerId: string;
  score: number;
  type: MoveType;
  /** Accepted by a vote of the opponents */
  voted: boolean;
  words: MoveWord[];
};

export type Vote = {
  /** Voters who approved and asked to add the words to the shared dictionary */
  addVotes?: string[];
  /** Epoch ms when the vote ends; non-answers count as "no" */
  deadline: number;
  placements: Placement[];
  playerId: string;
  /** playerId -> answer */
  votes: Record<string, boolean>;
  /** Words that are missing in the dictionary */
  words: string[];
};

export const FINISH_REASONS = ['tiles', 'passes', 'surrender'] as const;
export type FinishReason = (typeof FINISH_REASONS)[number];

export type GameResult = {
  reason: FinishReason;
  /** Empty array means a draw */
  winnerIds: string[];
};

export type GameState = {
  bag: Tile[];
  board: Board;
  /** Pass/timeout turns in a row (moves and exchanges reset it); a full round ends the game */
  consecutivePasses: number;
  createdAt: number;
  currentPlayer: number;
  hostId: string;
  id: string;
  moves: Move[];
  /** Id counter for players */
  nextPlayerId: number;
  players: Player[];
  result: GameResult | null;
  settings: GameSettings;
  /** Cells of the start word, if any */
  startWord: { cells: Cell[]; word: string } | null;
  status: GameStatus;
  /** Epoch ms when the current turn ends (null: no timer or paused) */
  turnDeadline: number | null;
  /** Remaining turn time while paused by a vote */
  turnPausedMs: number | null;
  /** Rejected votes in the current turn (limited to avoid spam) */
  turnVotes: number;
  vote: Vote | null;
};

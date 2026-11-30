import type { Letter } from '../../game/letters.ts';
import type { BotLevel } from './bot.ts';
import type { GameSettings } from './settings.ts';
import type { Board, Cell, GameResult, GameStatus, Move, Placement, Tile } from './state.ts';

/** What a particular browser sees: no bag contents, no opponents' racks */
export type GameView = {
  bagCount: number;
  board: Board;
  currentPlayerId: string | null;
  hostId: string;
  id: string;
  /** Cells of the last placed move */
  lastMoveCells: Cell[];
  /** Max players in a game */
  maxPlayers: number;
  moves: Move[];
  /** A pass (or a timeout) of the current player now ends the game: everybody else passed */
  passEndsGame: boolean;
  players: PlayerView[];
  /** Your rack, empty if you are not a player */
  rack: Tile[];
  result: GameResult | null;
  /** Server time, to correct the client clock for timers */
  serverNow: number;
  settings: GameSettings;
  startWord: string | null;
  status: GameStatus;
  turnDeadline: number | null;
  turnPausedMs: number | null;
  vote: VoteView | null;
  /** Rejected votes left in the current turn */
  votesLeft: number;
  /** Your player id, null for a spectator */
  you: string | null;
};

export type PlayerView = {
  bot: BotLevel | null;
  connected: boolean;
  id: string;
  name: string;
  rackCount: number;
  score: number;
  surrendered: boolean;
};

export type VoteView = {
  deadline: number;
  placements: Placement[];
  playerId: string;
  /** Who already answered (answers are hidden until the end) */
  voted: string[];
  words: string[];
};

/** Result of checking a placement without applying it (client preview and server validation) */
export type PlacementCheck = {
  cells: Cell[];
  score: number;
  words: { cells: Cell[]; letters: Letter[]; score: number; word: string }[];
};

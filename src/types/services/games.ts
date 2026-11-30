import type { Ctx, VoteResult } from '../../game/game.ts';
import type { BotLevel } from '../game/bot.ts';
import type { GameState } from '../game/state.ts';
import type { GameView } from '../game/view.ts';

/** One open SSE connection of a browser */
export type Subscriber = {
  send: (event: string, data: unknown) => void;
  userId: string;
};

export const NOTICE_TYPES = ['vote-result'] as const;
export type NoticeType = (typeof NOTICE_TYPES)[number];

/** One-off message to show as a toast (state changes come as full snapshots) */
export type Notice = { approved: boolean; playerId: string; type: 'vote-result'; words: string[] };

export type IGameService = {
  castVote(
    id: string,
    userId: string,
    approve: boolean,
    addToDictionary: boolean
  ): Promise<VoteResult | null>;
  /** With a bot level the game gets a computer opponent and starts immediately */
  create(
    userId: string,
    name: unknown,
    settings: unknown,
    botLevel?: BotLevel | null
  ): Promise<GameState>;
  get(id: string): Promise<GameState | null>;
  /**
   * Runs a mutation under the game's lock. On success persists the state, broadcasts views and
   * reschedules timers. On error the state is rolled back.
   */
  run<T>(id: string, fn: (state: GameState, ctx: Ctx) => T): Promise<T>;
  stop(): Promise<void>;
  subscribe(id: string, subscriber: Subscriber): Promise<() => void>;
  view(state: GameState, userId: string | null): GameView;
};

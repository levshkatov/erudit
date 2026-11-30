import type { Ctx, VoteResult } from '../game/game.ts';
import {
  addBot,
  applyBotDecision,
  castVote,
  createGame,
  currentPlayer,
  resolveVote,
  startGame,
  timeoutTurn,
  viewFor,
} from '../game/game.ts';
import { playedWords } from '../game/rules.ts';
import type { IDB } from '../types/container/container.ts';
import type { ILogger } from '../types/container/logger.ts';
import type { BotDecision, BotLevel } from '../types/game/bot.ts';
import type { GameState } from '../types/game/state.ts';
import type { GameView } from '../types/game/view.ts';
import type { IBotService } from '../types/services/bot.ts';
import type { IDictionaryService } from '../types/services/dictionary.ts';
import type { IGameService, Notice, Subscriber } from '../types/services/games.ts';
import { HttpError } from '../utils/http-error.ts';
import { randomCode } from './id.ts';

type Entry = {
  lastActive: number;
  /** Serializes mutations of one game */
  queue: Promise<unknown>;
  state: GameState;
  subscribers: Set<Subscriber>;
  timer: NodeJS.Timeout | null;
};

const HEARTBEAT_MS = 10_000;
/** The computer always "thinks" at least this long, so its move doesn't appear instantly */
const BOT_THINK_MS = 5_000;
/** Search time budget per level: the easy bot doesn't need to look far */
const BOT_SEARCH_MS: Record<BotLevel, number> = { easy: 800, hard: 3_000, medium: 1_500 };
const UNLOAD_IDLE_MS = 2 * 60 * 60 * 1000;
const GAME_ID_LENGTH = 6;
/** setTimeout can't take more than ~24.8 days */
const MAX_TIMER_MS = 2 ** 31 - 1;

export class GameService implements IGameService {
  private readonly bot: IBotService;
  /** Game id -> turn the bot is already working on, so a turn is never played twice */
  private readonly botTurns = new Map<string, string>();
  private readonly db: IDB;
  private readonly dictionary: IDictionaryService;
  private readonly entries = new Map<string, Entry>();
  private readonly intervals: NodeJS.Timeout[] = [];
  private readonly logger: ILogger;

  private constructor(db: IDB, dictionary: IDictionaryService, bot: IBotService, logger: ILogger) {
    this.bot = bot;
    this.db = db;
    this.dictionary = dictionary;
    this.logger = logger;
  }

  static async init(
    db: IDB,
    dictionary: IDictionaryService,
    bot: IBotService,
    logger: ILogger
  ): Promise<GameService> {
    const service = new GameService(db, dictionary, bot, logger);
    // Restore running games so their timers keep working after a restart
    const rows = await db.game.findMany({ where: { status: 'playing' } });
    for (const row of rows) service.load(row.state as unknown as GameState);
    if (rows.length) logger.info({ games: rows.length }, 'Restored running games');

    service.intervals.push(
      setInterval(() => service.heartbeat(), HEARTBEAT_MS),
      setInterval(() => service.unloadIdle(), 10 * 60 * 1000)
    );
    return service;
  }

  async castVote(
    id: string,
    userId: string,
    approve: boolean,
    addToDictionary: boolean
  ): Promise<VoteResult | null> {
    const result = await this.run(id, (state, ctx) =>
      castVote(state, userId, approve, addToDictionary, ctx)
    );
    if (result) await this.afterVote(id, result);
    return result;
  }

  async create(
    userId: string,
    name: unknown,
    settings: unknown,
    botLevel: BotLevel | null = null
  ): Promise<GameState> {
    let id = randomCode(GAME_ID_LENGTH);
    while (this.entries.has(id) || (await this.db.game.count({ where: { id } }))) {
      id = randomCode(GAME_ID_LENGTH);
    }
    const state = createGame({ hostName: name as string, id, now: Date.now(), settings, userId });
    if (botLevel) {
      // A game with the computer starts right away: no lobby
      addBot(state, botLevel);
      startGame(state, userId, { ...this.ctx(), startWords: this.dictionary.startWords() });
    }
    await this.db.game.create({
      data: { id, state: state, status: state.status },
    });
    this.load(state);
    this.logger.info({ bot: botLevel, gameId: id }, 'Game created');
    return state;
  }

  async get(id: string): Promise<GameState | null> {
    return (await this.entry(id))?.state ?? null;
  }

  async run<T>(id: string, fn: (state: GameState, ctx: Ctx) => T): Promise<T> {
    const entry = await this.entry(id);
    if (!entry) throw new HttpError(404, 'not_found', 'Игра не найдена');

    const task = entry.queue.then(async () => {
      const backup = structuredClone(entry.state);
      let result: T;
      try {
        result = fn(entry.state, this.ctx());
      } catch (err) {
        entry.state = backup;
        throw err;
      }
      this.logChanges(backup, entry.state);
      entry.lastActive = Date.now();
      await this.persist(entry.state);
      this.broadcast(entry);
      this.schedule(entry);
      this.maybeRunBot(entry);
      return result;
    });
    // Keep the queue alive after a failed task
    entry.queue = task.catch(() => undefined);
    return task;
  }

  async stop(): Promise<void> {
    for (const interval of this.intervals) clearInterval(interval);
    for (const entry of this.entries.values()) {
      if (entry.timer) clearTimeout(entry.timer);
      await entry.queue;
    }
  }

  async subscribe(id: string, subscriber: Subscriber): Promise<() => void> {
    const entry = await this.entry(id);
    if (!entry) throw new HttpError(404, 'not_found', 'Игра не найдена');
    entry.subscribers.add(subscriber);
    entry.lastActive = Date.now();
    // Presence changed: everybody gets fresh "connected" flags, the newcomer gets the state
    this.broadcast(entry);
    return () => {
      entry.subscribers.delete(subscriber);
      entry.lastActive = Date.now();
      this.broadcast(entry);
    };
  }

  view(state: GameState, userId: string | null): GameView {
    const entry = this.entries.get(state.id);
    const connected = new Set([...(entry?.subscribers ?? [])].map((s) => s.userId));
    return viewFor(state, userId, connected, Date.now());
  }

  private async afterVote(id: string, result: VoteResult): Promise<void> {
    const entry = await this.entry(id);
    this.logger.info(
      {
        addToDictionary: result.addToDictionary,
        approved: result.approved,
        gameId: id,
        words: result.words,
      },
      'Vote finished'
    );
    if (result.approved && result.addToDictionary) {
      await this.dictionary.add(result.words, 'vote');
    }
    if (entry) {
      this.notify(entry, {
        approved: result.approved,
        playerId: result.playerId,
        type: 'vote-result',
        words: result.words,
      });
    }
  }

  private broadcast(entry: Entry): void {
    for (const sub of entry.subscribers) {
      try {
        sub.send('state', this.view(entry.state, sub.userId));
      } catch (err) {
        this.logger.warn({ err, gameId: entry.state.id }, 'Failed to send state');
      }
    }
  }

  private ctx(): Ctx {
    return { isWord: (w) => this.dictionary.has(w), now: Date.now(), rng: Math.random };
  }

  private async entry(id: string): Promise<Entry | null> {
    if (typeof id !== 'string' || id.length > 32) return null;
    const cached = this.entries.get(id);
    if (cached) return cached;
    const row = await this.db.game.findUnique({ where: { id } });
    return row ? this.load(row.state as unknown as GameState) : null;
  }

  private heartbeat(): void {
    for (const entry of this.entries.values()) {
      for (const sub of entry.subscribers) {
        try {
          sub.send('ping', Date.now());
        } catch {
          // closed connection: removed by its own close handler
        }
      }
    }
  }

  private load(state: GameState): Entry {
    const existing = this.entries.get(state.id);
    if (existing) return existing;
    const entry: Entry = {
      lastActive: Date.now(),
      queue: Promise.resolve(),
      state,
      subscribers: new Set(),
      timer: null,
    };
    this.entries.set(state.id, entry);
    this.schedule(entry);
    this.maybeRunBot(entry);
    return entry;
  }

  /** What happened in the game: new moves, start and finish (enough to follow a game in the logs) */
  private logChanges(before: GameState, after: GameState): void {
    const gameId = after.id;
    if (after.players.length > before.players.length) {
      this.logger.info({ gameId, players: after.players.length }, 'Player joined');
    }
    if (before.status === 'lobby' && after.status === 'playing') {
      this.logger.info({ gameId, settings: after.settings }, 'Game started');
    }
    for (const move of after.moves.slice(before.moves.length)) {
      this.logger.info(
        {
          exchanged: move.exchanged || undefined,
          gameId,
          playerId: move.playerId,
          score: move.score,
          type: move.type,
          voted: move.voted || undefined,
          words: move.words.length ? move.words.map((w) => w.word) : undefined,
        },
        'Move'
      );
    }
    if (before.status !== 'finished' && after.status === 'finished') {
      this.logger.info(
        {
          gameId,
          moves: after.moves.length,
          reason: after.result?.reason,
          scores: Object.fromEntries(after.players.map((p) => [p.id, p.score])),
          winners: after.result?.winnerIds,
        },
        'Game finished'
      );
    }
  }

  /**
   * Plays the computer's turn: the search runs in the bot worker, the move is applied no sooner
   * than BOT_THINK_MS after the turn started (the client shows "thinking" phrases meanwhile).
   */
  private maybeRunBot(entry: Entry): void {
    const { state } = entry;
    const player = currentPlayer(state);
    if (!player?.bot || state.status !== 'playing' || state.vote) return;
    const turnKey = `${state.moves.length}:${state.currentPlayer}`;
    if (this.botTurns.get(state.id) === turnKey) return;
    this.botTurns.set(state.id, turnKey);

    const started = Date.now();
    const level = player.bot;
    void (async () => {
      let decision: BotDecision = { type: 'pass' };
      try {
        decision = await this.bot.decide({
          bagCount: state.bag.length,
          board: state.board,
          level,
          played: [...playedWords(state.moves, state.startWord?.word ?? null)],
          rack: player.rack,
          settings: state.settings,
          timeLimitMs: BOT_SEARCH_MS[level],
        });
      } catch (err) {
        this.logger.error({ err, gameId: state.id }, 'Bot search failed, passing');
      }
      const wait = BOT_THINK_MS - (Date.now() - started);
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        await this.run(state.id, (s, ctx) => {
          // The turn may have ended meanwhile (timeout, surrender, restart)
          if (s.status !== 'playing' || `${s.moves.length}:${s.currentPlayer}` !== turnKey) return;
          applyBotDecision(s, decision, ctx);
        });
      } catch (err) {
        this.logger.error({ err, gameId: state.id }, 'Bot move failed');
      }
    })();
  }

  private notify(entry: Entry, notice: Notice): void {
    for (const sub of entry.subscribers) {
      try {
        sub.send('notice', notice);
      } catch {
        // ignore closed connections
      }
    }
  }

  private async onDeadline(id: string): Promise<void> {
    try {
      const voteResult = await this.run(id, (state, ctx) => {
        if (state.vote && state.vote.deadline <= ctx.now) return resolveVote(state, ctx);
        timeoutTurn(state, ctx);
        return null;
      });
      if (voteResult) await this.afterVote(id, voteResult);
    } catch (err) {
      this.logger.error({ err, gameId: id }, 'Deadline handling failed');
    }
  }

  private async persist(state: GameState): Promise<void> {
    await this.db.game.update({
      data: {
        finishedAt: state.status === 'finished' ? new Date() : null,
        state: state,
        status: state.status,
      },
      where: { id: state.id },
    });
  }

  /** Wakes up at the vote deadline or the turn deadline */
  private schedule(entry: Entry): void {
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
    const { state } = entry;
    if (state.status !== 'playing') return;
    const deadline = state.vote ? state.vote.deadline : state.turnDeadline;
    if (deadline === null) return;

    const delay = Math.min(MAX_TIMER_MS, Math.max(0, deadline - Date.now()));
    entry.timer = setTimeout(() => {
      entry.timer = null;
      void this.onDeadline(state.id);
    }, delay);
  }

  private unloadIdle(): void {
    const now = Date.now();
    for (const [id, entry] of this.entries) {
      if (entry.subscribers.size === 0 && !entry.timer && now - entry.lastActive > UNLOAD_IDLE_MS) {
        this.entries.delete(id);
      }
    }
  }
}

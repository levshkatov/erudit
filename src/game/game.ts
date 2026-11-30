import type { BotDecision, BotLevel } from '../types/game/bot.ts';
import type { GameSettings } from '../types/game/settings.ts';
import type {
  Cell,
  FinishReason,
  GameState,
  Move,
  Placement,
  Player,
  Tile,
  Vote,
} from '../types/game/state.ts';
import type { GameView } from '../types/game/view.ts';
import { createBag, drawTiles } from './bag.ts';
import { CENTER, createBoard } from './board.ts';
import { fail, GameError } from './errors.ts';
import type { Letter } from './letters.ts';
import { isLetter } from './letters.ts';
import type { Random } from './random.ts';
import { shuffle } from './random.ts';
import { checkPlacement, playedWords } from './rules.ts';
import {
  MAX_PLAYERS,
  MAX_VOTES_PER_TURN,
  MIN_PLAYERS,
  normalizeSettings,
  START_WORD_LENGTHS,
  VOTE_SECONDS,
} from './settings.ts';

export const NAME_MAX_LENGTH = 20;

/** Side effects the engine needs, injected by the service (and by tests) */
export type Ctx = {
  /** Is the word in the dictionary (normalized form) */
  isWord: (word: string) => boolean;
  now: number;
  rng: Random;
};

export type PlaceResult =
  | { move: Move; ok: true }
  /** Words missing in the dictionary: the player may put them to a vote */
  | { ok: false; unknownWords: string[] };

export type VoteResult = {
  addToDictionary: boolean;
  approved: boolean;
  /** Who proposed the words */
  playerId: string;
  words: string[];
};

export const normalizeName = (raw: unknown): string => {
  const name =
    typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX_LENGTH) : '';
  if (!name) fail('name', 'Введите имя');
  return name;
};

const newPlayer = (state: GameState, userId: string, name: string): Player => ({
  id: `p${state.nextPlayerId++}`,
  name,
  rack: [],
  score: 0,
  surrendered: false,
  userId,
});

export const createGame = (args: {
  hostName: string;
  id: string;
  now: number;
  settings: unknown;
  userId: string;
}): GameState => {
  const state: GameState = {
    bag: [],
    board: createBoard(),
    consecutivePasses: 0,
    createdAt: args.now,
    currentPlayer: 0,
    hostId: '',
    id: args.id,
    moves: [],
    nextPlayerId: 1,
    players: [],
    result: null,
    settings: normalizeSettings(args.settings),
    startWord: null,
    status: 'lobby',
    turnDeadline: null,
    turnPausedMs: null,
    turnVotes: 0,
    vote: null,
  };
  const host = newPlayer(state, args.userId, normalizeName(args.hostName));
  state.players.push(host);
  state.hostId = host.id;
  return state;
};

export const findPlayer = (state: GameState, userId: string): Player | null =>
  state.players.find((p) => p.userId === userId) ?? null;

const requirePlayer = (state: GameState, userId: string): Player =>
  findPlayer(state, userId) ?? fail('not_player', 'Вы не участник этой игры');

const requireHost = (state: GameState, userId: string): Player => {
  const player = requirePlayer(state, userId);
  if (player.id !== state.hostId) fail('not_host', 'Это может только создатель игры');
  return player;
};

/** Joins the lobby or returns the existing player for this browser */
export const joinGame = (state: GameState, userId: string, rawName: unknown): Player => {
  const existing = findPlayer(state, userId);
  if (existing) return existing;
  if (state.status !== 'lobby') fail('started', 'Игра уже началась');
  if (state.players.length >= MAX_PLAYERS) fail('full', 'В игре уже нет мест');
  const player = newPlayer(state, userId, normalizeName(rawName));
  state.players.push(player);
  return player;
};

export const BOT_NAME = 'Компьютер';

/** Adds a computer player to the lobby */
export const addBot = (state: GameState, level: BotLevel): Player => {
  if (state.status !== 'lobby') fail('started', 'Игра уже началась');
  if (state.players.length >= MAX_PLAYERS) fail('full', 'В игре уже нет мест');
  const player = newPlayer(state, `bot:${level}`, BOT_NAME);
  player.bot = level;
  state.players.push(player);
  return player;
};

export const isBot = (player: Player | null | undefined): boolean => Boolean(player?.bot);

export const renamePlayer = (state: GameState, userId: string, rawName: unknown): void => {
  requirePlayer(state, userId).name = normalizeName(rawName);
};

export const updateSettings = (state: GameState, userId: string, raw: unknown): GameSettings => {
  requireHost(state, userId);
  if (state.status !== 'lobby') fail('started', 'Игра уже началась');
  state.settings = normalizeSettings(raw, state.settings);
  return state.settings;
};

const startTurnTimer = (state: GameState, now: number): void => {
  state.turnPausedMs = null;
  state.turnDeadline = state.settings.turnSeconds ? now + state.settings.turnSeconds * 1000 : null;
};

/** Puts a random fitting start word in the center row, taking its tiles from the bag */
const placeStartWord = (state: GameState, candidates: string[], rng: Random): void => {
  const row = CENTER.row;
  for (const word of shuffle([...candidates], rng)) {
    const letters = [...word];
    if (!START_WORD_LENGTHS.includes(letters.length) || !letters.every(isLetter)) continue;
    // Centered: 7 letters take columns 4..10, 6 letters 4..9; both cover the center
    const firstCol = CENTER.col - Math.floor(letters.length / 2);
    const picked: Tile[] = [];
    const bag = [...state.bag];
    for (const letter of letters) {
      const index = bag.findIndex((t) => !t.joker && t.letter === letter);
      if (index === -1) break;
      picked.push(...bag.splice(index, 1));
    }
    if (picked.length !== letters.length) continue;

    state.bag = bag;
    const cells: Cell[] = picked.map((tile, i) => {
      state.board[row]![firstCol + i] = { id: tile.id, joker: false, letter: tile.letter! };
      return { col: firstCol + i, row };
    });
    state.startWord = { cells, word };
    return;
  }
};

export const startGame = (
  state: GameState,
  userId: string,
  ctx: Ctx & { startWords: string[] }
): void => {
  requireHost(state, userId);
  if (state.status !== 'lobby') fail('started', 'Игра уже началась');
  if (state.players.length < MIN_PLAYERS) fail('players', 'Дождитесь второго игрока');

  state.bag = createBag(state.settings, ctx.rng);
  if (state.settings.startWord) placeStartWord(state, ctx.startWords, ctx.rng);
  for (const player of state.players) drawTiles(state.bag, player.rack, ctx.rng);
  state.currentPlayer = Math.floor(ctx.rng() * state.players.length);
  state.status = 'playing';
  startTurnTimer(state, ctx.now);
};

const activePlayers = (state: GameState): Player[] => state.players.filter((p) => !p.surrendered);

export const currentPlayer = (state: GameState): Player | null =>
  state.status === 'playing' ? (state.players[state.currentPlayer] ?? null) : null;

const requireTurn = (state: GameState, userId: string): Player => {
  if (state.status !== 'playing') fail('not_playing', 'Игра не идёт');
  const player = requirePlayer(state, userId);
  if (currentPlayer(state)?.id !== player.id) fail('not_your_turn', 'Сейчас не ваш ход');
  if (state.vote) fail('voting', 'Идёт голосование');
  return player;
};

const finish = (state: GameState, reason: FinishReason): void => {
  state.status = 'finished';
  state.turnDeadline = null;
  state.turnPausedMs = null;
  state.vote = null;
  const candidates = activePlayers(state);
  const best = Math.max(...candidates.map((p) => p.score));
  const winners = candidates.filter((p) => p.score === best);
  // Everybody has the same score: a draw (unless the others surrendered)
  const draw = winners.length === candidates.length && candidates.length > 1;
  state.result = { reason, winnerIds: draw ? [] : winners.map((p) => p.id) };
};

const nextTurn = (state: GameState, now: number): void => {
  if (activePlayers(state).length < 2) return finish(state, 'surrender');
  // Everybody passed (or timed out) once in a row: nobody can or wants to move
  if (state.consecutivePasses >= activePlayers(state).length) return finish(state, 'passes');
  do {
    state.currentPlayer = (state.currentPlayer + 1) % state.players.length;
  } while (state.players[state.currentPlayer]!.surrendered);
  state.turnVotes = 0;
  startTurnTimer(state, now);
};

const logMove = (
  state: GameState,
  move: Omit<Move, 'cells' | 'exchanged' | 'score' | 'voted' | 'words'> & Partial<Move>
): Move => {
  const full: Move = { cells: [], exchanged: 0, score: 0, voted: false, words: [], ...move };
  state.moves.push(full);
  return full;
};

const checkMove = (state: GameState, player: Player, placements: Placement[]) =>
  checkPlacement(
    state.board,
    placements,
    player.rack,
    state.settings,
    playedWords(state.moves, state.startWord?.word ?? null)
  );

const applyPlacement = (
  state: GameState,
  player: Player,
  placements: Placement[],
  ctx: Ctx,
  voted: boolean
): Move => {
  const check = checkMove(state, player, placements);
  for (const p of placements) {
    const tile = player.rack.find((t) => t.id === p.tileId)!;
    state.board[p.row]![p.col] = {
      id: tile.id,
      joker: tile.joker,
      letter: tile.joker ? (p.letter as Letter) : tile.letter!,
    };
  }
  const used = new Set(placements.map((p) => p.tileId));
  player.rack = player.rack.filter((t) => !used.has(t.id));
  player.score += check.score;
  drawTiles(state.bag, player.rack, ctx.rng);
  state.consecutivePasses = 0;

  const move = logMove(state, {
    cells: check.cells,
    playerId: player.id,
    score: check.score,
    type: 'place',
    voted,
    words: check.words.map(({ score, word }) => ({ score, word })),
  });
  if (player.rack.length === 0 && state.bag.length === 0) finish(state, 'tiles');
  else nextTurn(state, ctx.now);
  return move;
};

/** Places tiles if every formed word is in the dictionary */
export const placeTiles = (
  state: GameState,
  userId: string,
  placements: Placement[],
  ctx: Ctx
): PlaceResult => {
  const player = requireTurn(state, userId);
  const check = checkMove(state, player, placements);
  const unknownWords = [...new Set(check.words.map((w) => w.word).filter((w) => !ctx.isWord(w)))];
  if (unknownWords.length > 0) return { ok: false, unknownWords };
  return { move: applyPlacement(state, player, placements, ctx, false), ok: true };
};

export const requestVote = (
  state: GameState,
  userId: string,
  placements: Placement[],
  ctx: Ctx
): Vote => {
  const player = requireTurn(state, userId);
  if (state.players.some((p) => isBot(p) && !p.surrendered)) {
    fail('bot_vote', 'С компьютером голосования нет: слова проверяет только словарь');
  }
  if (state.turnVotes >= MAX_VOTES_PER_TURN)
    fail('votes_limit', 'Голосований в этом ходу больше нельзя');
  const check = checkMove(state, player, placements);
  const words = [...new Set(check.words.map((w) => w.word).filter((w) => !ctx.isWord(w)))];
  if (words.length === 0) fail('no_unknown', 'Все слова есть в словаре, голосование не нужно');

  state.turnPausedMs =
    state.turnDeadline === null ? null : Math.max(0, state.turnDeadline - ctx.now);
  state.turnDeadline = null;
  state.vote = {
    addVotes: [],
    deadline: ctx.now + VOTE_SECONDS * 1000,
    placements,
    playerId: player.id,
    votes: {},
    words,
  };
  return state.vote;
};

const voters = (state: GameState, vote: Vote): Player[] =>
  activePlayers(state).filter((p) => p.id !== vote.playerId);

const resumeTurn = (state: GameState, now: number): void => {
  if (state.turnPausedMs !== null) state.turnDeadline = now + state.turnPausedMs;
  state.turnPausedMs = null;
};

/** Ends the vote: by all answers or by the deadline (non-answers are "no") */
export const resolveVote = (state: GameState, ctx: Ctx): VoteResult => {
  const vote = state.vote ?? fail('no_vote', 'Голосования нет');
  const all = voters(state, vote);
  const yes = all.filter((p) => vote.votes[p.id] === true).length;
  const approved = yes > all.length / 2;
  // Added only if most voters approved and ticked "add to the dictionary"
  const add = all.filter((p) => vote.votes[p.id] === true && vote.addVotes?.includes(p.id));
  state.vote = null;
  const result: VoteResult = {
    addToDictionary: approved && add.length > all.length / 2,
    approved,
    playerId: vote.playerId,
    words: vote.words,
  };

  const proposer = state.players.find((p) => p.id === vote.playerId)!;
  if (approved) {
    resumeTurn(state, ctx.now);
    applyPlacement(state, proposer, vote.placements, ctx, true);
  } else {
    state.turnVotes++;
    resumeTurn(state, ctx.now);
  }
  return result;
};

/** Records an answer; resolves the vote when everybody answered */
export const castVote = (
  state: GameState,
  userId: string,
  approve: boolean,
  addToDictionary: boolean,
  ctx: Ctx
): VoteResult | null => {
  const vote = state.vote ?? fail('no_vote', 'Голосования нет');
  const player = requirePlayer(state, userId);
  if (player.id === vote.playerId) fail('own_vote', 'Нельзя голосовать за своё слово');
  if (!voters(state, vote).some((p) => p.id === player.id)) fail('not_voter', 'Вы не голосуете');
  vote.votes[player.id] = approve;
  if (approve && addToDictionary) vote.addVotes = [...(vote.addVotes ?? []), player.id];
  const answered = voters(state, vote).every((p) => p.id in vote.votes);
  return answered ? resolveVote(state, ctx) : null;
};

export const cancelVote = (state: GameState, userId: string, ctx: Ctx): void => {
  const vote = state.vote ?? fail('no_vote', 'Голосования нет');
  if (requirePlayer(state, userId).id !== vote.playerId)
    fail('not_proposer', 'Это не ваше голосование');
  state.vote = null;
  resumeTurn(state, ctx.now);
};

export const exchangeTiles = (
  state: GameState,
  userId: string,
  tileIds: number[],
  ctx: Ctx
): Move => {
  const player = requireTurn(state, userId);
  const ids = new Set(tileIds);
  if (ids.size === 0) fail('empty', 'Выберите фишки для обмена');
  const returned = player.rack.filter((t) => ids.has(t.id));
  if (returned.length !== ids.size) fail('not_in_rack', 'Этих фишек нет в руке');
  if (state.bag.length < returned.length) fail('bag', 'В мешке недостаточно фишек для обмена');

  player.rack = player.rack.filter((t) => !ids.has(t.id));
  drawTiles(state.bag, player.rack, ctx.rng);
  state.bag.push(...returned.map((t) => (t.joker ? { ...t, letter: null } : t)));
  shuffle(state.bag, ctx.rng);

  // An exchange is a real action: it doesn't count towards the "everybody passes" ending
  state.consecutivePasses = 0;
  const move = logMove(state, {
    exchanged: returned.length,
    playerId: player.id,
    type: 'exchange',
  });
  nextTurn(state, ctx.now);
  return move;
};

export const passTurn = (state: GameState, userId: string, ctx: Ctx): Move => {
  const player = requireTurn(state, userId);
  const move = logMove(state, { playerId: player.id, type: 'pass' });
  state.consecutivePasses++;
  nextTurn(state, ctx.now);
  return move;
};

/** Called by the timer when the turn deadline has passed */
export const timeoutTurn = (state: GameState, ctx: Ctx): Move | null => {
  if (state.status !== 'playing' || state.vote || state.turnDeadline === null) return null;
  if (state.turnDeadline > ctx.now) return null;
  const player = currentPlayer(state)!;
  const move = logMove(state, { playerId: player.id, type: 'timeout' });
  state.consecutivePasses++;
  nextTurn(state, ctx.now);
  return move;
};

export const surrender = (state: GameState, userId: string, ctx: Ctx): void => {
  if (state.status !== 'playing') fail('not_playing', 'Игра не идёт');
  const player = requirePlayer(state, userId);
  if (player.surrendered) return;
  player.surrendered = true;
  logMove(state, { playerId: player.id, type: 'surrender' });
  if (state.vote) {
    // The proposer or the last voter left: drop the vote
    state.vote = null;
    resumeTurn(state, ctx.now);
  }
  if (activePlayers(state).length < 2) return finish(state, 'surrender');
  if (currentPlayer(state)?.id === player.id) nextTurn(state, ctx.now);
};

/** Personalized snapshot for one browser */
export const viewFor = (
  state: GameState,
  userId: string | null,
  connectedUserIds: Set<string>,
  now: number
): GameView => {
  const me = userId ? findPlayer(state, userId) : null;
  const lastPlace = [...state.moves].reverse().find((m) => m.type === 'place');
  return {
    bagCount: state.bag.length,
    board: state.board,
    currentPlayerId: currentPlayer(state)?.id ?? null,
    hostId: state.hostId,
    id: state.id,
    lastMoveCells: lastPlace?.cells ?? [],
    maxPlayers: MAX_PLAYERS,
    moves: state.moves,
    passEndsGame:
      state.status === 'playing' && state.consecutivePasses + 1 >= activePlayers(state).length,
    players: state.players.map((p) => ({
      bot: p.bot ?? null,
      connected: isBot(p) || connectedUserIds.has(p.userId),
      id: p.id,
      name: p.name,
      rackCount: p.rack.length,
      score: p.score,
      surrendered: p.surrendered,
    })),
    rack: me?.rack ?? [],
    result: state.result,
    serverNow: now,
    settings: state.settings,
    startWord: state.startWord?.word ?? null,
    status: state.status,
    turnDeadline: state.turnDeadline,
    turnPausedMs: state.turnPausedMs,
    vote: state.vote && {
      deadline: state.vote.deadline,
      // Voters need letters of regular tiles too, to see the proposed word on the board
      placements: state.vote.placements.map((p) => ({
        ...p,
        letter:
          p.letter ??
          state.players
            .find((pl) => pl.id === state.vote!.playerId)
            ?.rack.find((t) => t.id === p.tileId)?.letter ??
          undefined,
      })),
      playerId: state.vote.playerId,
      voted: Object.keys(state.vote.votes),
      words: state.vote.words,
    },
    votesLeft: Math.max(0, MAX_VOTES_PER_TURN - state.turnVotes),
    you: me?.id ?? null,
  };
};

/**
 * Applies the computer player's decision for the current turn. Anything the engine rejects (it
 * shouldn't happen) turns into a pass, so a bot can never get the game stuck.
 */
export const applyBotDecision = (state: GameState, decision: BotDecision, ctx: Ctx): Move => {
  const player = currentPlayer(state);
  if (!player?.bot) fail('not_bot', 'Сейчас ходит не компьютер');
  const userId = player!.userId;
  try {
    if (decision.type === 'place') {
      const result = placeTiles(state, userId, decision.placements, ctx);
      if (result.ok) return result.move;
    } else if (decision.type === 'exchange') {
      return exchangeTiles(state, userId, decision.tileIds, ctx);
    }
  } catch (err) {
    if (!(err instanceof GameError)) throw err;
  }
  return passTurn(state, userId, ctx);
};

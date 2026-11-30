import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { drawTiles, isConsonantTile, isVowelTile } from '../../src/game/bag.ts';
import { createBoard } from '../../src/game/board.ts';
import { GameError } from '../../src/game/errors.ts';
import {
  cancelVote,
  castVote,
  createGame,
  exchangeTiles,
  joinGame,
  passTurn,
  placeTiles,
  requestVote,
  resolveVote,
  startGame,
  surrender,
  timeoutTurn,
  updateSettings,
  viewFor,
} from '../../src/game/game.ts';
import { ALPHABET, JOKER_COUNT, LETTERS } from '../../src/game/letters.ts';
import { seededRandom } from '../../src/game/random.ts';
import { checkPlacement, playedWords } from '../../src/game/rules.ts';
import { boardWord, ctx, setRack, startedGame, tiles, word } from './helpers.ts';

const expectError = (fn: () => unknown, code: string) =>
  assert.throws(fn, (err: unknown) => err instanceof GameError && err.code === code);

const totalLetters = ALPHABET.reduce((s, l) => s + LETTERS[l].count, 0);

describe('lobby', () => {
  it('creates, joins and validates names and limits', () => {
    const state = createGame({
      hostName: '  Аня  ',
      id: 'g',
      now: 0,
      settings: { mode: 'normal' },
      userId: 'u1',
    });
    assert.equal(state.players[0]!.name, 'Аня');
    assert.equal(state.settings.mode, 'normal');
    expectError(() => joinGame(state, 'u2', '   '), 'name');
    const p2 = joinGame(state, 'u2', 'Боря');
    assert.equal(joinGame(state, 'u2', 'другое имя').id, p2.id, 'rejoin returns the same player');
    expectError(() => joinGame(state, 'u3', 'Вера'), 'full');
  });

  it('lets only the host change settings and start, with clamped values', () => {
    const state = createGame({ hostName: 'Аня', id: 'g', now: 0, settings: {}, userId: 'u1' });
    joinGame(state, 'u2', 'Боря');
    expectError(() => updateSettings(state, 'u2', { mode: 'normal' }), 'not_host');
    const s = updateSettings(state, 'u1', { jokers: false, mode: 'bogus', turnSeconds: 5 });
    assert.equal(s.jokers, false);
    assert.equal(s.mode, 'crossword');
    assert.equal(s.turnSeconds, 10);
    expectError(() => startGame(state, 'u2', { ...ctx(), startWords: [] }), 'not_host');
    startGame(state, 'u1', { ...ctx(), startWords: [] });
    assert.equal(state.status, 'playing');
    assert.equal(state.bag.length, totalLetters - 14, 'no jokers in the bag');
    expectError(() => joinGame(state, 'u3', 'Вера'), 'started');
  });

  it('places a 6-letter start word centered over the middle cell', () => {
    const state = createGame({
      hostName: 'Аня',
      id: 'g',
      now: 0,
      settings: { startWord: true },
      userId: 'u1',
    });
    joinGame(state, 'u2', 'Боря');
    startGame(state, 'u1', { ...ctx(), startWords: ['ворота'] });
    assert.equal(state.startWord?.word, 'ворота');
    assert.equal(boardWord(state.board, 7, 4, 6), 'ворота');
    assert.ok(state.board[7]![7], 'covers the center');
  });

  it('deals 7 tiles, places the start word from the bag', () => {
    const state = startedGame({ startWord: true });
    assert.equal(state.startWord?.word, 'трактор');
    assert.equal(boardWord(state.board, 7, 4, 7), 'трактор');
    assert.equal(state.bag.length, totalLetters + JOKER_COUNT - 14 - 7);
    for (const p of state.players) assert.equal(p.rack.length, 7);
  });
});

describe('turns', () => {
  it('places a valid word, scores it, draws tiles and passes the turn', () => {
    const state = startedGame();
    const rack = setRack(state, 0, 'котабвг');
    const result = placeTiles(state, 'u1', word(rack, 'кот', 7, 6), ctx());
    assert.ok(result.ok);
    assert.equal(state.players[0]!.score, result.move.score);
    assert.equal(state.players[0]!.rack.length, 7);
    assert.equal(state.currentPlayer, 1);
    expectError(() => passTurn(state, 'u1', ctx()), 'not_your_turn');
  });

  it('rejects a word played in an earlier move, by any player', () => {
    const state = startedGame({ startWord: true });
    // the start word ТРАКТОР lies in row 7, cols 4..10
    const r1 = setRack(state, 0, 'ок');
    assert.ok(placeTiles(state, 'u1', word(r1, 'ок', 8, 4, 'v'), ctx()).ok); // ТОК down from Т
    const r2 = setRack(state, 1, 'окир');
    expectError(() => placeTiles(state, 'u2', word(r2, 'ок', 8, 8, 'v'), ctx()), 'repeat');
    expectError(
      () => requestVote(state, 'u2', word(r2, 'ок', 8, 8, 'v'), ctx({ isWord: () => false })),
      'repeat'
    );
    assert.ok(placeTiles(state, 'u2', word(r2, 'ир', 8, 8, 'v'), ctx()).ok); // ТИР is new
  });

  it('knows the played words, the start word included', () => {
    const state = startedGame({ startWord: true });
    const rack = setRack(state, 0, 'ок');
    placeTiles(state, 'u1', word(rack, 'ок', 8, 4, 'v'), ctx());
    assert.deepEqual([...playedWords(state.moves, 'трактор')].sort(), ['ток', 'трактор']);
    const empty = createBoard();
    const kot = tiles('кот');
    expectError(
      () => checkPlacement(empty, word(kot, 'кот', 7, 6), kot, state.settings, new Set(['кот'])),
      'repeat'
    );
  });

  it('reports unknown words without changing the state', () => {
    const state = startedGame();
    const rack = setRack(state, 0, 'тко');
    const result = placeTiles(state, 'u1', word(rack, 'тко', 7, 6), ctx());
    assert.deepEqual(result, { ok: false, unknownWords: ['тко'] });
    assert.equal(state.currentPlayer, 0);
    assert.equal(state.players[0]!.rack.length, 3);
  });

  it('accepts a word by vote and pauses the timer meanwhile', () => {
    const state = startedGame({ turnSeconds: 60 });
    state.turnDeadline = ctx().now + 40_000;
    const rack = setRack(state, 0, 'тко');
    const vote = requestVote(state, 'u1', word(rack, 'тко', 7, 6), ctx());
    assert.deepEqual(vote.words, ['тко']);
    assert.equal(state.turnDeadline, null);
    assert.equal(state.turnPausedMs, 40_000);
    expectError(() => castVote(state, 'u1', true, false, ctx()), 'own_vote');
    const result = castVote(state, 'u2', true, true, ctx());
    assert.deepEqual(result, {
      addToDictionary: true,
      approved: true,
      playerId: 'p1',
      words: ['тко'],
    });
    assert.equal(boardWord(state.board, 7, 6, 3), 'тко');
    assert.equal(state.moves.at(-1)!.voted, true);
    assert.equal(state.currentPlayer, 1);
  });

  it('adds the word to the dictionary only if the voter ticks it', () => {
    const state = startedGame();
    const rack = setRack(state, 0, 'тко');
    requestVote(state, 'u1', word(rack, 'тко', 7, 6), ctx());
    const result = castVote(state, 'u2', true, false, ctx())!;
    assert.equal(result.approved, true);
    assert.equal(result.addToDictionary, false);
  });

  it('resumes the same turn when the vote is rejected or times out, and limits votes', () => {
    const state = startedGame({ turnSeconds: 60 });
    state.turnDeadline = ctx().now + 30_000;
    const rack = setRack(state, 0, 'тко');
    requestVote(state, 'u1', word(rack, 'тко', 7, 6), ctx());
    const rejected = castVote(state, 'u2', false, true, ctx())!;
    assert.equal(rejected.approved, false);
    assert.equal(rejected.addToDictionary, false, 'a rejected word is never added');
    assert.equal(state.currentPlayer, 0);
    assert.equal(state.turnDeadline, ctx().now + 30_000);

    requestVote(state, 'u1', word(rack, 'тко', 7, 6), ctx());
    // Nobody answered before the deadline: "no"
    assert.equal(resolveVote(state, ctx()).approved, false);
    expectError(() => requestVote(state, 'u1', word(rack, 'тко', 7, 6), ctx()), 'votes_limit');
  });

  it('lets the proposer cancel a vote', () => {
    const state = startedGame();
    const rack = setRack(state, 0, 'тко');
    requestVote(state, 'u1', word(rack, 'тко', 7, 6), ctx());
    expectError(() => passTurn(state, 'u1', ctx()), 'voting');
    cancelVote(state, 'u1', ctx());
    assert.equal(state.vote, null);
    passTurn(state, 'u1', ctx());
    assert.equal(state.currentPlayer, 1);
  });

  it('exchanges tiles keeping the bag size', () => {
    const state = startedGame();
    const bagBefore = state.bag.length;
    const rack = state.players[0]!.rack;
    exchangeTiles(state, 'u1', [rack[0]!.id, rack[1]!.id], ctx());
    assert.equal(state.bag.length, bagBefore);
    assert.equal(state.players[0]!.rack.length, 7);
    assert.equal(state.moves.at(-1)!.exchanged, 2);
  });

  it('does not end the game when exchanges alternate with passes', () => {
    const state = startedGame();
    for (let i = 0; i < 6; i++) {
      const rack = state.players[0]!.rack;
      exchangeTiles(state, 'u1', [rack[0]!.id], ctx());
      passTurn(state, 'u2', ctx());
    }
    assert.equal(state.status, 'playing');
  });

  it('ends the game after one round of passes and warns before the last one', () => {
    const state = startedGame();
    assert.equal(viewFor(state, 'u1', new Set(), 0).passEndsGame, false);
    passTurn(state, 'u1', ctx());
    assert.equal(state.status, 'playing');
    assert.equal(viewFor(state, 'u2', new Set(), 0).passEndsGame, true);
    passTurn(state, 'u2', ctx());
    assert.equal(state.status, 'finished');
    assert.equal(state.result?.reason, 'passes');
    assert.deepEqual(state.result?.winnerIds, [], 'draw at 0:0');
  });

  it('times out the turn only after the deadline', () => {
    const state = startedGame({ turnSeconds: 20 });
    state.turnDeadline = 5_000;
    assert.equal(timeoutTurn(state, ctx({ now: 4_999 })), null);
    assert.equal(timeoutTurn(state, ctx({ now: 5_000 }))?.type, 'timeout');
    assert.equal(state.currentPlayer, 1);
    assert.equal(state.turnDeadline, 5_000 + 20_000);
  });

  it('finishes with the other player winning on surrender', () => {
    const state = startedGame();
    surrender(state, 'u2', ctx());
    assert.equal(state.status, 'finished');
    assert.deepEqual(state.result, { reason: 'surrender', winnerIds: ['p1'] });
  });

  it('finishes when the bag is empty and a player uses all tiles; no rack penalty', () => {
    const state = startedGame();
    state.bag = [];
    const rack = setRack(state, 0, 'кот');
    state.players[1]!.score = 1;
    placeTiles(state, 'u1', word(rack, 'кот', 7, 6), ctx());
    assert.equal(state.status, 'finished');
    assert.equal(state.result?.reason, 'tiles');
    assert.equal(state.players[1]!.score, 1);
  });

  it('hides the bag and opponent racks in the view', () => {
    const state = startedGame();
    const view = viewFor(state, 'u2', new Set(['u1']), 123);
    assert.equal(view.you, 'p2');
    assert.equal(view.rack, state.players[1]!.rack);
    assert.equal(view.players[0]!.connected, true);
    assert.equal(view.players[1]!.connected, false);
    assert.ok(!('bag' in view));
    assert.equal(viewFor(state, 'stranger', new Set(), 0).rack.length, 0);
  });
});

describe('drawTiles balance', () => {
  it('gives at least 2 vowels and 2 consonants when the bag allows it', () => {
    const rng = seededRandom(7);
    for (let i = 0; i < 2000; i++) {
      const bag = tiles(
        ALPHABET.flatMap((l) => Array<string>(LETTERS[l].count).fill(l)).join('') + '***'
      );
      // shuffle via draw order randomness
      bag.sort(() => rng() - 0.5);
      const rack = [] as typeof bag;
      drawTiles(bag, rack, rng);
      const jokers = rack.filter((t) => t.joker).length;
      assert.ok(rack.filter(isVowelTile).length + jokers >= 2, 'vowels');
      assert.ok(rack.filter(isConsonantTile).length + jokers >= 2, 'consonants');
      assert.equal(rack.length, 7);
    }
  });
});

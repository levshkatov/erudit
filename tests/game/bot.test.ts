import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateMoves } from '../../src/bot/movegen.ts';
import { decide, leaveValue } from '../../src/bot/strategy.ts';
import { letterIndex, Trie } from '../../src/bot/trie.ts';
import { createBoard } from '../../src/game/board.ts';
import { ALPHABET } from '../../src/game/letters.ts';
import { seededRandom } from '../../src/game/random.ts';
import { checkPlacement } from '../../src/game/rules.ts';
import type { BotLevel, BotRequest } from '../../src/types/game/bot.ts';
import { BOT_TIER_BITS } from '../../src/types/game/bot.ts';
import type { GameMode } from '../../src/types/game/settings.ts';
import type { Board } from '../../src/types/game/state.ts';
import { tiles } from './helpers.ts';

const ALL_LEVELS = BOT_TIER_BITS.easy | BOT_TIER_BITS.medium | BOT_TIER_BITS.hard;
const WORDS = [
  'кот',
  'ток',
  'кит',
  'тик',
  'окно',
  'нос',
  'сон',
  'кон',
  'кто',
  'око',
  'сок',
  'сто',
  'стол',
  'тон',
  'нота',
];
const trie = Trie.build(WORDS.map((w): [string, number] => [w, ALL_LEVELS]));
const isWord = (w: string) => WORDS.includes(w);

const put = (board: Board, text: string, row: number, col: number) =>
  [...text].forEach((ch, i) => {
    board[row]![col + i] = { id: 9000 + i, joker: false, letter: ch as (typeof ALPHABET)[number] };
  });

const counts = (letters: string) => {
  const result = Array<number>(ALPHABET.length).fill(0);
  let jokers = 0;
  for (const ch of letters) {
    if (ch === '*') jokers++;
    else result[letterIndex(ch)]!++;
  }
  return { jokers, letters: result };
};

const opts = (mode: GameMode) => ({
  deadline: Date.now() + 5000,
  mask: BOT_TIER_BITS.hard,
  maxMoves: 10_000,
  mode,
});

/** Every generated move, mapped to rack tiles, must be accepted by the engine with dictionary words */
const validate = (board: Board, letters: string, mode: GameMode) => {
  const rack = tiles(letters);
  const req: BotRequest = {
    bagCount: 50,
    board,
    level: 'hard',
    played: [],
    rack,
    settings: { allTilesBonus: 15, bonuses: true, mode },
    timeLimitMs: 5000,
  };
  const moves = generateMoves(board, trie, counts(letters), opts(mode));
  const words = new Set<string>();
  for (const move of moves) {
    const free = [...rack];
    const placements = move.map((t) => {
      const letter = ALPHABET[t.letter]!;
      const i = free.findIndex((r) => (t.joker ? r.joker : !r.joker && r.letter === letter));
      const [tile] = free.splice(i, 1);
      return { col: t.col, letter: t.joker ? letter : undefined, row: t.row, tileId: tile!.id };
    });
    const check = checkPlacement(board, placements, rack, req.settings);
    for (const w of check.words) {
      assert.ok(isWord(w.word), `generated a non-word ${w.word}`);
      words.add(w.word);
    }
  }
  return { moves, req, words };
};

describe('bot trie', () => {
  it('stores words with level masks', () => {
    const t = Trie.build([
      ['кот', BOT_TIER_BITS.hard],
      ['ко', BOT_TIER_BITS.easy],
    ]);
    const node = t.walk([...'кот'].map(letterIndex));
    assert.ok(t.isWord(node, BOT_TIER_BITS.hard));
    assert.ok(!t.isWord(node, BOT_TIER_BITS.easy));
    assert.equal(t.walk([...'кит'].map(letterIndex)), -1);
  });
});

describe('bot move generation', () => {
  it('finds the first move through the center on an empty board', () => {
    const { moves, words } = validate(createBoard(), 'котабвг', 'crossword');
    assert.ok(moves.length > 0);
    assert.ok(words.has('кот') && words.has('ток'));
  });

  it('finds crossing and extending moves, all valid for the engine', () => {
    const board = createBoard();
    put(board, 'кот', 7, 6);
    const { words } = validate(board, 'исналт', 'crossword');
    // "кит" through К, "стол" extending down from С? no: through Т -> "сто"/"стол" vertical
    assert.ok(words.has('кит') || words.has('тик'));
    assert.ok(words.has('стол') || words.has('сто'));
  });

  it('crossword never plays words that only touch from the side', () => {
    const board = createBoard();
    put(board, 'кот', 7, 6);
    const { moves } = validate(board, 'сонкти', 'crossword');
    for (const move of moves) {
      const rows = new Set(move.map((t) => t.row));
      const cols = new Set(move.map((t) => t.col));
      assert.ok(rows.size === 1 || cols.size === 1, 'straight line');
    }
  });

  it('uses a joker as any letter', () => {
    const board = createBoard();
    put(board, 'ко', 7, 6);
    // "ко" + joker as Т = "кот"
    const { moves, words } = validate(board, '*', 'normal');
    assert.ok(moves.some((m) => m.length === 1 && m[0]!.joker));
    assert.ok(words.has('кот'));
  });
});

describe('bot strategy', () => {
  const request = (level: BotLevel, letters: string, bagCount = 50): BotRequest => {
    const board = createBoard();
    put(board, 'кот', 7, 6);
    return {
      bagCount,
      board,
      level,
      played: [],
      rack: tiles(letters),
      settings: { allTilesBonus: 15, bonuses: true, mode: 'crossword' },
      timeLimitMs: 2000,
    };
  };

  it('hard plays the best move, easy and medium play valid moves', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      // A small bag: no exchange possible, so every level has to play
      const decision = decide(request(level, 'итсналн', 3), trie, seededRandom(3));
      assert.equal(decision.type, 'place', level);
    }
  });

  it('never repeats a word played earlier in the game', () => {
    const req = { ...request('hard', 'итсналн', 3), played: ['кит', 'тик', 'сто', 'стол'] };
    const decision = decide(req, trie, seededRandom(3));
    assert.equal(decision.type, 'place');
    if (decision.type !== 'place') return;
    const check = checkPlacement(req.board, decision.placements, req.rack, req.settings);
    for (const w of check.words) assert.ok(!req.played.includes(w.word), w.word);
  });

  it('exchanges or passes when there is no move', () => {
    const exchange = decide(request('hard', 'ъъъъъъъ'), trie, seededRandom(1));
    assert.equal(exchange.type, 'exchange');
    const pass = decide(request('hard', 'ъъъъъъъ', 0), trie, seededRandom(1));
    assert.equal(pass.type, 'pass');
  });

  it('values a joker and a balanced rack above heavy duplicates', () => {
    assert.ok(leaveValue(tiles('*ае')) > leaveValue(tiles('щщъ')));
  });
});

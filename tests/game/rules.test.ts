import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createBoard, PREMIUM_LAYOUT } from '../../src/game/board.ts';
import { GameError } from '../../src/game/errors.ts';
import { LETTERS } from '../../src/game/letters.ts';
import { checkPlacement } from '../../src/game/rules.ts';
import type { Board } from '../../src/types/game/state.ts';
import { tiles, word } from './helpers.ts';

const SETTINGS = { allTilesBonus: 15, bonuses: true, mode: 'crossword' } as const;
const v = (letter: keyof typeof LETTERS) => LETTERS[letter].value;

const put = (board: Board, text: string, row: number, col: number, dir: 'h' | 'v' = 'h') => {
  [...text].forEach((ch, i) => {
    board[dir === 'h' ? row : row + i]![dir === 'h' ? col + i : col] = {
      id: 9000 + row * 100 + col + i,
      joker: false,
      letter: ch as keyof typeof LETTERS,
    };
  });
};

const expectError = (fn: () => unknown, code: string) =>
  assert.throws(fn, (err: unknown) => err instanceof GameError && err.code === code);

describe('board layout', () => {
  it('has the classic premium counts and a plain center', () => {
    const count = (p: string) => PREMIUM_LAYOUT.flat().filter((x) => x === p).length;
    assert.equal(count('tw'), 8);
    assert.equal(count('dw'), 16);
    assert.equal(count('tl'), 12);
    assert.equal(count('dl'), 24);
    assert.equal(PREMIUM_LAYOUT[7]![7], null);
  });
});

describe('checkPlacement', () => {
  it('requires the first word to cross the center', () => {
    const rack = tiles('кот');
    expectError(
      () => checkPlacement(createBoard(), word(rack, 'кот', 0, 0), rack, SETTINGS),
      'center'
    );
    const check = checkPlacement(createBoard(), word(rack, 'кот', 7, 6), rack, SETTINGS);
    assert.deepEqual(
      check.words.map((w) => w.word),
      ['кот']
    );
    // (7,7) is plain, no premiums on 7,6..7,8
    assert.equal(check.score, v('к') + v('о') + v('т'));
  });

  it('rejects a single tile as the first move, tiles off a line and gaps', () => {
    const rack = tiles('кот');
    expectError(
      () => checkPlacement(createBoard(), word(rack, 'к', 7, 7), rack, SETTINGS),
      'short'
    );
    const diagonal = [
      { col: 7, row: 7, tileId: rack[0]!.id },
      { col: 8, row: 8, tileId: rack[1]!.id },
    ];
    expectError(() => checkPlacement(createBoard(), diagonal, rack, SETTINGS), 'line');
    const gap = [
      { col: 6, row: 7, tileId: rack[0]!.id },
      { col: 8, row: 7, tileId: rack[1]!.id },
    ];
    expectError(() => checkPlacement(createBoard(), gap, rack, SETTINGS), 'gap');
  });

  it('requires later words to touch existing tiles', () => {
    const board = createBoard();
    put(board, 'кот', 7, 6);
    const rack = tiles('сон');
    expectError(() => checkPlacement(board, word(rack, 'сон', 0, 0), rack, SETTINGS), 'detached');
  });

  it('lets existing tiles fill the gap and counts premiums only for new tiles', () => {
    const board = createBoard();
    put(board, 'о', 7, 7); // existing О in the center
    const rack = tiles('кт');
    // К at (7,6), О existing, Т at (7,8): no premiums there
    const check = checkPlacement(
      board,
      [
        { col: 6, row: 7, tileId: rack[0]!.id },
        { col: 8, row: 7, tileId: rack[1]!.id },
      ],
      rack,
      SETTINGS
    );
    assert.equal(check.words[0]!.word, 'кот');
  });

  it('applies letter and word multipliers, or none when bonuses are off', () => {
    const board = createBoard();
    put(board, 'кот', 7, 6);
    const rack = tiles('ит');
    // Vertical "кит" down from К at (7,6): И at (8,6) is a dl square, Т at (9,6) is plain
    const placements = word(rack, 'ит', 8, 6, 'v');
    const withBonuses = checkPlacement(board, placements, rack, SETTINGS);
    assert.equal(withBonuses.words[0]!.word, 'кит');
    assert.equal(withBonuses.score, v('к') + v('и') * 2 + v('т'));
    const plain = checkPlacement(board, placements, rack, { ...SETTINGS, bonuses: false });
    assert.equal(plain.score, v('к') + v('и') + v('т'));
  });

  it('counts cross words in crossword mode and ignores them in normal mode', () => {
    const board = createBoard();
    put(board, 'кот', 7, 6);
    const rack = tiles('то');
    // "то" right under "ко" of "кот": forms "кт" and "оо" vertically
    const placements = word(rack, 'то', 8, 6);
    const crossword = checkPlacement(board, placements, rack, SETTINGS);
    assert.deepEqual(crossword.words.map((w) => w.word).sort(), ['кт', 'оо', 'то'].sort());
    const normal = checkPlacement(board, placements, rack, { ...SETTINGS, mode: 'normal' });
    assert.deepEqual(
      normal.words.map((w) => w.word),
      ['то']
    );
  });

  it('scores a joker as zero and adds the all-tiles bonus', () => {
    const rack = tiles('тракто*');
    const placements = word(rack, 'трактор', 7, 4);
    const check = checkPlacement(createBoard(), placements, rack, SETTINGS);
    const letters = v('т') * 2 + v('р') + v('а') + v('к') + v('о');
    // (7,4)..(7,10): no premiums in that span except none; Р is a joker (0)
    assert.equal(check.words[0]!.word, 'трактор');
    assert.equal(check.score, letters + 15);
    const noBonus = checkPlacement(createBoard(), placements, rack, {
      ...SETTINGS,
      allTilesBonus: 0,
    });
    assert.equal(noBonus.score, letters);
  });

  it('requires a letter for a joker and tiles from the rack', () => {
    const rack = tiles('к*');
    expectError(
      () =>
        checkPlacement(
          createBoard(),
          [
            { col: 7, row: 7, tileId: rack[1]!.id },
            { col: 8, row: 7, tileId: rack[0]!.id },
          ],
          rack,
          SETTINGS
        ),
      'joker_letter'
    );
    expectError(
      () => checkPlacement(createBoard(), [{ col: 7, row: 7, tileId: 1 }], rack, SETTINGS),
      'not_in_rack'
    );
  });
});

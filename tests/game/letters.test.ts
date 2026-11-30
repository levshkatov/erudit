import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALPHABET, isLetter, JOKER_COUNT, LETTERS } from '../../src/game/letters.ts';
import { isWordShape, normalizeWord } from '../../src/game/words.ts';

const infos = Object.values(LETTERS);
const total = infos.reduce((sum, info) => sum + info.count, 0);

describe('letters', () => {
  it('has all 32 letters а–я without ё, in order', () => {
    assert.equal(ALPHABET.length, 32);
    assert.equal(new Set(ALPHABET).size, 32);
    assert.ok(!ALPHABET.includes('ё' as never));
    assert.deepEqual([...ALPHABET].sort(), [...ALPHABET]);
    assert.deepEqual(Object.keys(LETTERS).sort(), [...ALPHABET]);
  });

  it('has at least one tile of every letter and values 1..10', () => {
    for (const letter of ALPHABET) {
      const { count, value } = LETTERS[letter];
      assert.ok(Number.isInteger(count) && count >= 1, `${letter}: count ${count}`);
      assert.ok(Number.isInteger(value) && value >= 1 && value <= 10, `${letter}: value ${value}`);
    }
  });

  it('has 100..110 letters and 3 jokers', () => {
    assert.ok(total >= 100 && total <= 110, `total ${total}`);
    assert.equal(JOKER_COUNT, 3);
  });

  it('has 40..45% vowels, marked exactly for а е и о у ы э ю я', () => {
    const vowels = ALPHABET.filter((l) => LETTERS[l].vowel);
    assert.deepEqual(vowels, ['а', 'е', 'и', 'о', 'у', 'ы', 'э', 'ю', 'я']);
    const share = vowels.reduce((sum, l) => sum + LETTERS[l].count, 0) / total;
    assert.ok(share >= 0.4 && share <= 0.45, `vowel share ${share}`);
  });

  it('keeps a sane value spread', () => {
    const ones = infos.filter((i) => i.value === 1).reduce((sum, i) => sum + i.count, 0);
    assert.ok(ones / total <= 0.55, `1-point tiles ${ones / total}`);
    assert.ok(infos.filter((i) => i.value === 10).length <= 2);
  });

  it('isLetter accepts only the 32 letters', () => {
    for (const letter of ALPHABET) assert.ok(isLetter(letter));
    for (const s of ['ё', 'Я', 'a', '', 'аб', '*']) assert.ok(!isLetter(s), s);
  });
});

describe('words', () => {
  it('normalizes case, ё and spaces', () => {
    assert.equal(normalizeWord('  Ёлка '), 'елка');
    assert.equal(normalizeWord('ЭРУДИТ'), 'эрудит');
  });

  it('checks the word shape', () => {
    assert.ok(isWordShape('еж'));
    assert.ok(isWordShape('а'.repeat(15)));
    assert.ok(!isWordShape('а'));
    assert.ok(!isWordShape('а'.repeat(16)));
    assert.ok(!isWordShape('ёж'));
    assert.ok(!isWordShape('жар-птица'));
    assert.ok(!isWordShape('Кот'));
    assert.ok(!isWordShape('cat'));
  });
});

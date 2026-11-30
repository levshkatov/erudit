import { ALPHABET } from '../game/letters.ts';

const SIZE = ALPHABET.length;
const LETTER_INDEX = new Map<string, number>(ALPHABET.map((l, i) => [l, i]));

export const letterIndex = (letter: string): number => LETTER_INDEX.get(letter) ?? -1;

/**
 * Prefix tree over letter indexes 0..31. Children live in one flat Int32Array (node * 32 + letter),
 * 0 = no child (the root is node 0 and is never a child). Each node keeps a bit mask of the bot
 * levels for which the path to it is a whole word.
 */
export class Trie {
  private next: Int32Array;
  private nodes = 1;
  private terminal: Uint8Array;

  constructor(capacity = 1 << 16) {
    this.next = new Int32Array(capacity * SIZE);
    this.terminal = new Uint8Array(capacity);
  }

  get size(): number {
    return this.nodes;
  }

  static build(words: Iterable<[string, number]>): Trie {
    const trie = new Trie();
    for (const [word, mask] of words) trie.add(word, mask);
    return trie;
  }

  add(word: string, mask: number): void {
    let node = 0;
    for (const ch of word) {
      const l = letterIndex(ch);
      if (l < 0) return;
      let child = this.next[node * SIZE + l]!;
      if (child === 0) {
        child = this.allocate();
        this.next[node * SIZE + l] = child;
      }
      node = child;
    }
    this.terminal[node]! |= mask;
  }

  /** Child node or 0 */
  child(node: number, letter: number): number {
    return this.next[node * SIZE + letter]!;
  }

  isWord(node: number, mask: number): boolean {
    return (this.terminal[node]! & mask) !== 0;
  }

  /** Node for a sequence of letter indexes from `node`, or -1 */
  walk(letters: readonly number[], node = 0): number {
    let cur = node;
    for (const l of letters) {
      cur = this.child(cur, l);
      if (cur === 0) return -1;
    }
    return cur;
  }

  private allocate(): number {
    if (this.nodes >= this.terminal.length) {
      const next = new Int32Array(this.next.length * 2);
      next.set(this.next);
      this.next = next;
      const terminal = new Uint8Array(this.terminal.length * 2);
      terminal.set(this.terminal);
      this.terminal = terminal;
    }
    return this.nodes++;
  }
}

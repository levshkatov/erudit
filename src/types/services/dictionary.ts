export const WORD_SOURCES = ['import', 'vote', 'admin'] as const;
export type WordSource = (typeof WORD_SOURCES)[number];

export type IDictionaryService = {
  readonly size: number;
  /** Adds normalized valid words, returns how many were new */
  add(words: string[], source: WordSource): Promise<number>;
  has(word: string): boolean;
  /** Common 6 and 7-letter words for the start word */
  startWords(): string[];
};

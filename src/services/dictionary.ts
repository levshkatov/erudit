import { existsSync } from 'node:fs';
import { START_WORD_LENGTHS } from '../game/settings.ts';
import { isWordShape, normalizeWord } from '../game/words.ts';
import type { IDB } from '../types/container/container.ts';
import type { ILogger } from '../types/container/logger.ts';
import type { BotWord } from '../types/game/bot.ts';
import { BOT_TIER_BITS } from '../types/game/bot.ts';
import type { IDictionaryService, WordSource } from '../types/services/dictionary.ts';
import { importWordsFile } from './dictionary-import.ts';

const EASY_BOT_MAX_LENGTH = 6;

/** All words live in memory (tens of thousands of short strings, a few MB) */
export class DictionaryService implements IDictionaryService {
  private readonly bot: BotWord[] = [];
  private readonly common: string[] = [];
  private readonly db: IDB;
  private readonly logger: ILogger;
  private readonly words = new Set<string>();

  private constructor(db: IDB, logger: ILogger) {
    this.db = db;
    this.logger = logger;
  }

  get size(): number {
    return this.words.size;
  }

  static async init(db: IDB, logger: ILogger, wordsFile: string): Promise<DictionaryService> {
    const service = new DictionaryService(db, logger);
    // Empty dictionary, or one imported before the "known" flag existed: (re)import the file
    if ((await db.word.count({ where: { known: true } })) === 0 && existsSync(wordsFile)) {
      logger.info({ wordsFile }, 'Importing the dictionary');
      await importWordsFile(db, wordsFile);
    }
    const rows = await db.word.findMany({ select: { common: true, known: true, word: true } });
    for (const { common, known, word } of rows) {
      service.words.add(word);
      const length = [...word].length;
      if (common && START_WORD_LENGTHS.includes(length)) service.common.push(word);
      if (known) {
        // Bot levels: hard knows every "known" word, medium the common ones, easy the short ones
        let tiers = BOT_TIER_BITS.hard;
        if (common) tiers |= BOT_TIER_BITS.medium;
        if (common && length <= EASY_BOT_MAX_LENGTH) tiers |= BOT_TIER_BITS.easy;
        service.bot.push([word, tiers]);
      }
    }
    if (rows.length === 0) {
      logger.warn(
        'Dictionary is empty: run `npm run dict:import` or put data/words.tsv and restart'
      );
    } else {
      logger.info(
        { botWords: service.bot.length, startWords: service.common.length, words: rows.length },
        'Dictionary loaded'
      );
    }
    return service;
  }

  async add(rawWords: string[], source: WordSource): Promise<number> {
    const fresh = [...new Set(rawWords.map(normalizeWord))].filter(
      (w) => isWordShape(w) && !this.words.has(w)
    );
    if (fresh.length === 0) return 0;
    await this.db.word.createMany({ data: fresh.map((word) => ({ source, word })) });
    for (const w of fresh) this.words.add(w);
    this.logger.info({ source, words: fresh }, 'Words added to the dictionary');
    return fresh.length;
  }

  botWords(): BotWord[] {
    return this.bot;
  }

  has(word: string): boolean {
    return this.words.has(normalizeWord(word));
  }

  startWords(): string[] {
    return this.common;
  }
}

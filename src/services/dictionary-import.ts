import { readFile } from 'node:fs/promises';
import { isWordShape, normalizeWord } from '../game/words.ts';
import type { IDB } from '../types/container/container.ts';

const BATCH = 500;

/**
 * Upserts words from a `word<TAB>common` file (built by scripts/dictionary/build.ts).
 * Words added by votes or admins are kept; the "common" flag is refreshed.
 */
export const importWordsFile = async (db: IDB, file: string): Promise<number> => {
  const rows = (await readFile(file, 'utf8'))
    .split('\n')
    .map((line) => line.split('\t'))
    .map(([word, common]) => ({ common: common === '1', word: normalizeWord(word ?? '') }))
    .filter((r) => isWordShape(r.word));

  const now = new Date().toISOString();
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const placeholders = batch.map(() => '(?, ?, ?, ?)').join(', ');
    await db.$executeRawUnsafe(
      `INSERT INTO "Word" ("word", "common", "source", "createdAt") VALUES ${placeholders}
       ON CONFLICT("word") DO UPDATE SET "common" = excluded."common"`,
      ...batch.flatMap((r) => [r.word, r.common ? 1 : 0, 'import', now])
    );
  }
  return rows.length;
};

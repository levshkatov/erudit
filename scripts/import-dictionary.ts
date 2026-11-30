/**
 * Loads the dictionary into the database.
 *   node scripts/import-dictionary.ts            build data/words.tsv if missing, then import
 *   node scripts/import-dictionary.ts --rebuild  re-run the build (re-downloads if the cache is gone)
 * Words added by votes or by admins are kept; the "common" flag is refreshed from the build.
 * A running app picks up new words after a restart (an empty dictionary is imported on start).
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { loadConfig } from '../src/container/config.ts';
import { createDB } from '../src/container/db.ts';
import { importWordsFile } from '../src/services/dictionary-import.ts';

const config = loadConfig();
const db = await createDB(config);

try {
  if (process.argv.includes('--rebuild') || !existsSync(config.wordsFile)) {
    execFileSync(process.execPath, ['scripts/dictionary/build.ts'], { stdio: 'inherit' });
  }
  const imported = await importWordsFile(db, config.wordsFile);
  const total = await db.word.count();
  const common = await db.word.count({ where: { common: true } });
  console.log(`Imported ${imported} words. Dictionary: ${total} words, ${common} common.`);
} finally {
  await db.$disconnect();
}

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Imports every .ts module under `dir` recursively; returns [relative path without .ts, module] */
export const loadModules = async <T>(dir: string): Promise<[string, T][]> => {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((e) => e.isFile() && e.name.endsWith('.ts') && !e.name.endsWith('.test.ts'))
    .map((e) => path.join(e.parentPath, e.name))
    .sort();
  return Promise.all(
    files.map(async (file): Promise<[string, T]> => {
      const relative = path.relative(dir, file).replace(/\.ts$/, '').split(path.sep).join('/');
      return [relative, (await import(pathToFileURL(file).href)) as T];
    })
  );
};

import { fileURLToPath } from 'node:url';
import type { Env, IConfig } from '../types/container/config.ts';
import { ENVS } from '../types/container/config.ts';

const DEV_SECRET = 'local-dev-cookie-secret-change-me-0123456789';

export const loadConfig = (): IConfig => {
  try {
    process.loadEnvFile();
  } catch {
    // no .env: use the real environment (docker passes env vars)
  }
  const env = process.env;
  const nodeEnv = (ENVS as readonly string[]).includes(env['NODE_ENV'] ?? '')
    ? (env['NODE_ENV'] as Env)
    : 'local';

  const cookieSecret = env['COOKIE_SECRET'] || (nodeEnv === 'production' ? '' : DEV_SECRET);
  if (cookieSecret.length < 32) {
    throw new Error('COOKIE_SECRET must be set to a random string of at least 32 chars');
  }

  return {
    adminToken: env['ADMIN_TOKEN'] ?? '',
    cookieSecret,
    databaseUrl: env['DATABASE_URL'] || 'file:./data/erudit.db',
    env: nodeEnv,
    host: env['HOST'] || '127.0.0.1',
    logLevel: env['LOG_LEVEL'] || (nodeEnv === 'production' ? 'info' : 'debug'),
    port: Number(env['PORT'] || 3000),
    publicDir: fileURLToPath(new URL('../../public/', import.meta.url)),
    wordsFile: env['WORDS_FILE'] || 'data/words.tsv',
  };
};

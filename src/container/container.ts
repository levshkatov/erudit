import type { FastifyInstance } from 'fastify';
import { DictionaryService } from '../services/dictionary.ts';
import { GameService } from '../services/games.ts';
import type { IContainer } from '../types/container/container.ts';
import { loadConfig } from './config.ts';
import { createDB } from './db.ts';
import { createLogger } from './logger.ts';
import { createServer } from './server.ts';

export type App = { container: IContainer; server: FastifyInstance; stop: () => Promise<void> };

export const initApp = async (): Promise<App> => {
  const config = loadConfig();
  const logger = createLogger(config);
  const db = await createDB(config);
  const dictionary = await DictionaryService.init(
    db,
    logger.child({ module: 'dictionary' }),
    config.wordsFile
  );
  const games = await GameService.init(db, dictionary, logger.child({ module: 'games' }));
  const container: IContainer = { config, db, dictionary, games, logger };
  const server = await createServer(container);

  const stop = async () => {
    await server.close();
    await games.stop();
    await db.$disconnect();
  };
  return { container, server, stop };
};

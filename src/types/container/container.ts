import type { PrismaClient } from '../../generated/prisma/client.ts';
import type { IBotService } from '../services/bot.ts';
import type { IDictionaryService } from '../services/dictionary.ts';
import type { IGameService } from '../services/games.ts';
import type { IConfig } from './config.ts';
import type { ILogger } from './logger.ts';

export type IDB = PrismaClient;

export type IContainer = {
  bot: IBotService;
  config: IConfig;
  db: IDB;
  dictionary: IDictionaryService;
  games: IGameService;
  logger: ILogger;
};

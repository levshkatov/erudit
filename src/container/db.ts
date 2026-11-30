import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '../generated/prisma/client.ts';
import type { IConfig } from '../types/container/config.ts';
import type { IDB } from '../types/container/container.ts';

export const createDB = async (config: IConfig): Promise<IDB> => {
  const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: config.databaseUrl }) });
  // WAL: readers don't block the writer; fine for a single process
  await db.$queryRawUnsafe('PRAGMA journal_mode = WAL');
  await db.$queryRawUnsafe('PRAGMA busy_timeout = 5000');
  return db;
};

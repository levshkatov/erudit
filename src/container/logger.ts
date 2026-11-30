import { pino } from 'pino';
import type { IConfig } from '../types/container/config.ts';
import type { ILogger } from '../types/container/logger.ts';

export const createLogger = (config: IConfig): ILogger =>
  pino({
    level: config.logLevel,
    // Pretty output only for local development (pino-pretty is a dev dependency)
    ...(config.env === 'local'
      ? {
          transport: {
            options: {
              colorize: true,
              ignore: 'pid,hostname',
              singleLine: true,
              translateTime: 'SYS:HH:MM:ss.l',
            },
            target: 'pino-pretty',
          },
        }
      : {}),
  });

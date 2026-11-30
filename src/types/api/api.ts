import type { FastifyReply, FastifyRequest } from 'fastify';
import type { IContainer } from '../container/container.ts';
import type { ILogger } from '../container/logger.ts';

export type APIContext<Req = Record<string, unknown>> = {
  container: IContainer;
  /** Query and JSON body merged; untrusted, validate before use */
  data: Req;
  logger: ILogger;
  reply: FastifyReply;
  request: FastifyRequest;
  /** Browser identity from the signed uid cookie */
  userId: string;
};

/** Default export of a file in src/api/: the route is the file path, src/api/games/create.ts -> /api/games/create */
export type APIHandler<Req = Record<string, unknown>, Res = unknown> = (
  ctx: APIContext<Req>
) => Promise<Res>;

export const API_METHODS = ['GET', 'POST'] as const;
export type APIMethod = (typeof API_METHODS)[number];

export type APIModule = {
  default: APIHandler;
  /** POST by default */
  method?: APIMethod;
};

export type APIOk<T = unknown> = { data: T; ok: true };
export type APIError = { error: { code: string; message: string }; ok: false };
export type APIResponse<T = unknown> = APIOk<T> | APIError;

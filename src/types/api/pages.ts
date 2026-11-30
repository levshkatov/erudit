import type { FastifyReply, FastifyRequest } from 'fastify';
import type { IContainer } from '../container/container.ts';

export type PageContext = {
  /** Changes when static files change; appended to their URLs to bust caches */
  assetVersion: string;
  container: IContainer;
  params: Record<string, string>;
  reply: FastifyReply;
  request: FastifyRequest;
  userId: string;
};

/** A file in src/pages/: GET route returning HTML */
export type PageModule = {
  default: (ctx: PageContext) => Promise<string>;
  url: string;
};

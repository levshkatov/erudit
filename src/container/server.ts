import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import Fastify from 'fastify';
import { GameError } from '../game/errors.ts';
import { randomToken } from '../services/id.ts';
import type { APIModule, APIResponse } from '../types/api/api.ts';
import type { PageModule } from '../types/api/pages.ts';
import type { IContainer } from '../types/container/container.ts';
import { HttpError } from '../utils/http-error.ts';
import { notFoundPage } from '../views/errors.ts';
import { loadModules } from './loader.ts';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
  }
}

const UID_COOKIE = 'uid';
const UID_MAX_AGE = 60 * 60 * 24 * 365 * 2;

const assetVersion = async (publicDir: string): Promise<string> => {
  const hash = createHash('sha256');
  for (const file of ['app.js', 'styles.css']) {
    hash.update(await readFile(`${publicDir}${file}`).catch(() => Buffer.from(file)));
  }
  return hash.digest('hex').slice(0, 10);
};

const errorBody = (err: unknown): { body: APIResponse; status: number } => {
  if (err instanceof GameError) {
    return { body: { error: { code: err.code, message: err.message }, ok: false }, status: 400 };
  }
  if (err instanceof HttpError) {
    return {
      body: { error: { code: err.code, message: err.message }, ok: false },
      status: err.status,
    };
  }
  const status = (err as { statusCode?: number }).statusCode;
  if (status && status >= 400 && status < 500) {
    return {
      body: { error: { code: 'bad_request', message: 'Некорректный запрос' }, ok: false },
      status,
    };
  }
  return {
    body: {
      error: { code: 'internal', message: 'Что-то пошло не так, попробуйте ещё раз' },
      ok: false,
    },
    status: 500,
  };
};

export const createServer = async (container: IContainer): Promise<FastifyInstance> => {
  const { config, logger } = container;
  // forceCloseConnections: SSE streams never end on their own, close() must not wait for them
  const app = Fastify({ bodyLimit: 64 * 1024, forceCloseConnections: true, trustProxy: true });
  const version = await assetVersion(config.publicDir);

  await app.register(fastifyCookie, { secret: config.cookieSecret });
  await app.register(fastifyStatic, {
    immutable: config.env === 'production',
    maxAge: config.env === 'production' ? '30d' : 0,
    prefix: '/static/',
    root: config.publicDir,
  });

  // Every browser gets a long-lived signed id; it is the player's identity in games
  app.decorateRequest('userId', '');
  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    const raw = request.cookies[UID_COOKIE];
    const unsigned = raw ? request.unsignCookie(raw) : null;
    if (unsigned?.valid && unsigned.value) {
      request.userId = unsigned.value;
      return;
    }
    request.userId = randomToken();
    reply.setCookie(UID_COOKIE, request.userId, {
      httpOnly: true,
      maxAge: UID_MAX_AGE,
      path: '/',
      sameSite: 'lax',
      secure: config.env === 'production',
      signed: true,
    });
  });

  const apiDir = fileURLToPath(new URL('../api/', import.meta.url));
  for (const [route, mod] of await loadModules<APIModule>(apiDir)) {
    if (typeof mod.default !== 'function')
      throw new Error(`src/api/${route}.ts must export default handler`);
    const url = `/api/${route}`;
    const handlerLogger = logger.child({ route: url });
    app.route({
      handler: async (request, reply) => {
        const data = {
          ...(request.query as Record<string, unknown>),
          ...((request.body && typeof request.body === 'object' ? request.body : {}) as Record<
            string,
            unknown
          >),
        };
        try {
          const result = await mod.default({
            container,
            data,
            logger: handlerLogger,
            reply,
            request,
            userId: request.userId,
          });
          if (reply.sent) return reply;
          return { data: result ?? null, ok: true } satisfies APIResponse;
        } catch (err) {
          const { body, status } = errorBody(err);
          if (status >= 500) handlerLogger.error({ err }, 'Request failed');
          else {
            handlerLogger.info(
              { code: body.ok ? '' : body.error.code, gameId: data['id'] },
              'Request rejected'
            );
          }
          if (reply.sent) return reply;
          return reply.status(status).send(body);
        }
      },
      method: mod.method ?? 'POST',
      url,
    });
  }

  const pagesDir = fileURLToPath(new URL('../pages/', import.meta.url));
  for (const [file, mod] of await loadModules<PageModule>(pagesDir)) {
    if (typeof mod.default !== 'function' || !mod.url)
      throw new Error(`src/pages/${file}.ts must export url and default`);
    app.get(mod.url, async (request, reply) => {
      const html = await mod.default({
        assetVersion: version,
        container,
        params: request.params as Record<string, string>,
        reply,
        request,
        userId: request.userId,
      });
      if (reply.sent) return reply;
      return reply.type('text/html; charset=utf-8').header('Cache-Control', 'no-store').send(html);
    });
  }

  app.setNotFoundHandler(async (request, reply) => {
    if (request.url.startsWith('/api/')) {
      return reply
        .status(404)
        .send({ error: { code: 'not_found', message: 'Не найдено' }, ok: false });
    }
    return reply.status(404).type('text/html; charset=utf-8').send(notFoundPage(version));
  });

  app.setErrorHandler(async (err, _request, reply) => {
    const { body, status } = errorBody(err);
    if (status >= 500) logger.error({ err }, 'Unhandled error');
    return reply.status(status).send(body);
  });

  return app;
};

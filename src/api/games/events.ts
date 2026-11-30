import type { APIHandler } from '../../types/api/api.ts';
import { str } from '../../utils/parse.ts';

export const method = 'GET';

/**
 * Server-Sent Events: personalized game snapshots ("state"), one-off "notice" messages and a
 * "ping" every 10 s (Cloudflare drops idle connections after 100 s). EventSource reconnects (after 1 s) by
 * itself and gets the full state again, so nothing is lost on a dropped connection.
 */
export default (async ({ container, data, reply, userId }) => {
  const id = str(data, 'id', 32);
  if (!(await container.games.get(id))) {
    return reply
      .status(404)
      .send({ error: { code: 'not_found', message: 'Игра не найдена' }, ok: false });
  }
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, {
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream; charset=utf-8',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 1000\n\n');
  const unsubscribe = await container.games.subscribe(id, {
    send: (event, payload) => {
      if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    },
    userId,
  });
  // ServerResponse "close" fires when the browser goes away (IncomingMessage "close" fires right
  // after a GET request is read, so it can't be used here)
  res.on('close', () => {
    unsubscribe();
  });
  return null;
}) satisfies APIHandler;

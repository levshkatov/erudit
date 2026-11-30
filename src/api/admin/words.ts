import { timingSafeEqual } from 'node:crypto';
import type { APIHandler } from '../../types/api/api.ts';
import { HttpError } from '../../utils/http-error.ts';

/**
 * Adds words to the dictionary: POST /api/admin/words, header `Authorization: Bearer <ADMIN_TOKEN>`,
 * body {"words": ["слово", ...]}. Disabled when ADMIN_TOKEN is empty.
 */
export default (async ({ container, data, request }) => {
  const token = container.config.adminToken;
  const given = (request.headers.authorization ?? '').replace(/^Bearer /, '');
  const ok =
    token.length > 0 &&
    given.length === token.length &&
    timingSafeEqual(Buffer.from(given), Buffer.from(token));
  if (!ok) throw new HttpError(403, 'forbidden', 'Нет доступа');

  const words = data['words'];
  if (
    !Array.isArray(words) ||
    words.length > 10_000 ||
    !words.every((w) => typeof w === 'string')
  ) {
    throw new HttpError(400, 'bad_request', 'Ожидается {"words": ["слово", ...]}');
  }
  const added = await container.dictionary.add(words, 'admin');
  return { added, total: container.dictionary.size };
}) satisfies APIHandler;

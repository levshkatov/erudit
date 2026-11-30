import type { APIHandler } from '../types/api/api.ts';

export const method = 'GET';

export default (async ({ container }) => ({
  words: container.dictionary.size,
})) satisfies APIHandler;

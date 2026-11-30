import type { APIHandler } from '../../types/api/api.ts';
import { bool, str } from '../../utils/parse.ts';

export default (async ({ container, data, userId }) => {
  await container.games.castVote(
    str(data, 'id', 32),
    userId,
    bool(data, 'approve'),
    bool(data, 'addToDictionary')
  );
  return null;
}) satisfies APIHandler;

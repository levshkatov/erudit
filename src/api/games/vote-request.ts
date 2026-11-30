import { requestVote } from '../../game/game.ts';
import type { APIHandler } from '../../types/api/api.ts';
import { bool, placements, str } from '../../utils/parse.ts';

export default (async ({ container, data, userId }) => {
  const moves = placements(data);
  const addToDictionary = bool(data, 'addToDictionary');
  await container.games.run(str(data, 'id', 32), (state, ctx) =>
    requestVote(state, userId, moves, addToDictionary, ctx)
  );
  return null;
}) satisfies APIHandler;

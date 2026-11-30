import { requestVote } from '../../game/game.ts';
import type { APIHandler } from '../../types/api/api.ts';
import { placements, str } from '../../utils/parse.ts';

export default (async ({ container, data, userId }) => {
  const moves = placements(data);
  await container.games.run(str(data, 'id', 32), (state, ctx) =>
    requestVote(state, userId, moves, ctx)
  );
  return null;
}) satisfies APIHandler;

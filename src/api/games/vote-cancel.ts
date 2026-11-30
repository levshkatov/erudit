import { cancelVote } from '../../game/game.ts';
import type { APIHandler } from '../../types/api/api.ts';
import { str } from '../../utils/parse.ts';

export default (async ({ container, data, userId }) => {
  await container.games.run(str(data, 'id', 32), (state, ctx) => cancelVote(state, userId, ctx));
  return null;
}) satisfies APIHandler;

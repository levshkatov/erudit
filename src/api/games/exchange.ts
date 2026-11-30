import { exchangeTiles } from '../../game/game.ts';
import type { APIHandler } from '../../types/api/api.ts';
import { intArray, str } from '../../utils/parse.ts';

export default (async ({ container, data, userId }) => {
  const tileIds = intArray(data, 'tileIds');
  await container.games.run(str(data, 'id', 32), (state, ctx) =>
    exchangeTiles(state, userId, tileIds, ctx)
  );
  return null;
}) satisfies APIHandler;

import { placeTiles } from '../../game/game.ts';
import type { APIHandler } from '../../types/api/api.ts';
import { placements, str } from '../../utils/parse.ts';

/** Places tiles; returns unknownWords instead of failing so the player can ask for a vote */
export default (async ({ container, data, userId }) => {
  const moves = placements(data);
  const result = await container.games.run(str(data, 'id', 32), (state, ctx) =>
    placeTiles(state, userId, moves, ctx)
  );
  return result.ok ? { score: result.move.score } : { unknownWords: result.unknownWords };
}) satisfies APIHandler;

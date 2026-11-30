import { startGame } from '../../game/game.ts';
import type { APIHandler } from '../../types/api/api.ts';
import { str } from '../../utils/parse.ts';

export default (async ({ container, data, userId }) => {
  const startWords = container.dictionary.startWords();
  await container.games.run(str(data, 'id', 32), (state, ctx) =>
    startGame(state, userId, { ...ctx, startWords })
  );
  return null;
}) satisfies APIHandler;

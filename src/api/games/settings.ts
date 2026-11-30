import { updateSettings } from '../../game/game.ts';
import type { APIHandler } from '../../types/api/api.ts';
import { str } from '../../utils/parse.ts';

/** Host changes settings in the lobby */
export default (async ({ container, data, userId }) =>
  container.games.run(str(data, 'id', 32), (state) =>
    updateSettings(state, userId, data['settings'])
  )) satisfies APIHandler;

import type { APIHandler } from '../../types/api/api.ts';

/** Creates a game in the lobby; the creator becomes its host */
export default (async ({ container, data, userId }) => {
  const state = await container.games.create(userId, data['name'], data['settings']);
  return { id: state.id };
}) satisfies APIHandler;

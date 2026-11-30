import { findPlayer } from '../game/game.ts';
import type { PageContext } from '../types/api/pages.ts';
import { initialUiState } from '../types/game/ui.ts';
import { notFoundPage } from '../views/errors.ts';
import { gamePage } from '../views/game.ts';
import { joinPage } from '../views/join.ts';

export const url = '/g/:id';

export default async ({
  assetVersion,
  container,
  params,
  reply,
  request,
  userId,
}: PageContext): Promise<string> => {
  const state = await container.games.get(params['id'] ?? '');
  if (!state) {
    reply.status(404);
    return notFoundPage(assetVersion);
  }
  const view = container.games.view(state, userId);
  const isPlayer = Boolean(findPlayer(state, userId));
  // Not a player yet and there is room: ask for a name. Otherwise show the game (as a spectator).
  if (!isPlayer && state.status === 'lobby' && state.players.length < view.maxPlayers) {
    return joinPage(assetVersion, view);
  }
  const inviteUrl = `${request.protocol}://${request.host}/g/${state.id}`;
  return gamePage(assetVersion, view, initialUiState(), inviteUrl);
};

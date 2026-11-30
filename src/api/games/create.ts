import type { APIHandler } from '../../types/api/api.ts';
import type { BotLevel } from '../../types/game/bot.ts';
import { BOT_LEVELS } from '../../types/game/bot.ts';
import { HttpError } from '../../utils/http-error.ts';

/**
 * Creates a game in the lobby; the creator becomes its host.
 * With {"bot": "easy" | "medium" | "hard"} it's a game with the computer that starts right away.
 */
export default (async ({ container, data, userId }) => {
  const bot = data['bot'];
  if (bot !== undefined && bot !== null && !BOT_LEVELS.includes(bot as BotLevel)) {
    throw new HttpError(400, 'bad_request', 'Неизвестный уровень компьютера');
  }
  const state = await container.games.create(
    userId,
    data['name'],
    data['settings'],
    (bot as BotLevel | undefined) ?? null
  );
  return { id: state.id };
}) satisfies APIHandler;

import type { BotDecision, BotRequest } from '../game/bot.ts';

export type IBotService = {
  decide(request: BotRequest): Promise<BotDecision>;
  stop(): Promise<void>;
};

/** Expected rule violation; the message is shown to the player as is */
export class GameError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'GameError';
    this.code = code;
  }
}

export const fail = (code: string, message: string): never => {
  throw new GameError(code, message);
};

import type { Placement } from '../types/game/state.ts';
import { HttpError } from './http-error.ts';

const bad = (message: string): never => {
  throw new HttpError(400, 'bad_request', message);
};

export const str = (data: Record<string, unknown>, key: string, max = 200): string => {
  const value = data[key];
  if (typeof value !== 'string' || value.length === 0 || value.length > max)
    bad(`Некорректное поле ${key}`);
  return value as string;
};

export const bool = (data: Record<string, unknown>, key: string): boolean => {
  const value = data[key];
  if (typeof value !== 'boolean') bad(`Некорректное поле ${key}`);
  return value as boolean;
};

export const intArray = (data: Record<string, unknown>, key: string, max = 7): number[] => {
  const value = data[key];
  if (!Array.isArray(value) || value.length > max || !value.every(Number.isInteger)) {
    bad(`Некорректное поле ${key}`);
  }
  return value as number[];
};

/** Shape check only; game rules validate the rest */
export const placements = (data: Record<string, unknown>, key = 'placements'): Placement[] => {
  const value = data[key];
  if (!Array.isArray(value) || value.length === 0 || value.length > 7) bad('Некорректный ход');
  return (value as unknown[]).map((raw) => {
    const p = (raw ?? {}) as Record<string, unknown>;
    if (![p['row'], p['col'], p['tileId']].every(Number.isInteger)) bad('Некорректный ход');
    if (p['letter'] !== undefined && typeof p['letter'] !== 'string') bad('Некорректный ход');
    return {
      col: p['col'] as number,
      ...(typeof p['letter'] === 'string' ? { letter: p['letter'] as Placement['letter'] } : {}),
      row: p['row'] as number,
      tileId: p['tileId'] as number,
    };
  });
};

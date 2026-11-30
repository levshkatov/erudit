import { formatTurnSeconds, TURN_SECONDS_STEPS } from '../src/game/settings.ts';
import type { GameSettings } from '../src/types/game/settings.ts';
import { turnStepIndex } from '../src/views/settings.ts';

export type SettingsChange =
  | { settings: Partial<GameSettings>; type: 'change' }
  | { type: 'custom-open' }
  /** Slider moved: only update the label until the user releases it */
  | { label: string; type: 'preview' };

/** Translates a click/input inside the settings form into a change */
export const settingsEvent = (event: Event, current: GameSettings): SettingsChange | null => {
  const target = (event.target as Element | null)?.closest<HTMLElement>('[data-action]');
  if (!target) return null;
  const action = target.dataset['action'];

  if (action === 'setting' && event.type === 'click') {
    const key = target.dataset['setting'] as keyof GameSettings;
    const value = JSON.parse(target.dataset['value'] ?? 'null') as unknown;
    return { settings: { [key]: value }, type: 'change' };
  }
  if (action === 'timer-custom' && event.type === 'click') {
    return current.turnSeconds === null || current.turnSeconds === undefined
      ? { settings: { turnSeconds: 60 }, type: 'change' }
      : { type: 'custom-open' };
  }
  if (action === 'timer-step' && event.type === 'click') {
    const delta = Number(target.dataset['delta']);
    const index = turnStepIndex(current.turnSeconds ?? 60) + delta;
    const seconds =
      TURN_SECONDS_STEPS[Math.max(0, Math.min(TURN_SECONDS_STEPS.length - 1, index))]!;
    return { settings: { turnSeconds: seconds }, type: 'change' };
  }
  if (action === 'timer-range') {
    const seconds = TURN_SECONDS_STEPS[Number((target as HTMLInputElement).value)]!;
    if (event.type === 'input') return { label: formatTurnSeconds(seconds), type: 'preview' };
    if (event.type === 'change') return { settings: { turnSeconds: seconds }, type: 'change' };
  }
  return null;
};

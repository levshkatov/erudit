import { normalizeSettings } from '../src/game/settings.ts';
import type { BotLevel } from '../src/types/game/bot.ts';
import { BOT_LEVELS } from '../src/types/game/bot.ts';
import type { GameSettings } from '../src/types/game/settings.ts';
import type { Opponent } from '../src/views/home.ts';
import { opponentPicker, OPPONENTS, submitLabel } from '../src/views/home.ts';
import { settingsForm } from '../src/views/settings.ts';
import { errorText, post } from './api.ts';
import { $, pageData } from './dom.ts';
import { settingsEvent } from './settings.ts';
import { load, save } from './storage.ts';

const SETTINGS_KEY = 'settings';

export const initHome = (): void => {
  const form = $<HTMLFormElement>('[data-form="create"]')!;
  const root = $('[data-settings-root]')!;
  const errorEl = $('[data-error]')!;
  const nameInput = form.elements.namedItem('name') as HTMLInputElement;

  const fromPage = pageData<{ settings: GameSettings }>()?.settings;
  const saved = ((): unknown => {
    try {
      return JSON.parse(load(SETTINGS_KEY) ?? 'null');
    } catch {
      return null;
    }
  })();
  let settings = normalizeSettings(saved, fromPage);
  let customOpen = false;
  nameInput.value = load('name') ?? '';

  const opponentRoot = $('[data-opponent-root]')!;
  const submit = $<HTMLButtonElement>('[data-submit]')!;
  let opponent: Opponent = OPPONENTS.includes(load('opponent') as Opponent)
    ? (load('opponent') as Opponent)
    : 'friend';
  let level: BotLevel = BOT_LEVELS.includes(load('bot-level') as BotLevel)
    ? (load('bot-level') as BotLevel)
    : 'medium';
  const renderOpponent = () => {
    opponentRoot.innerHTML = opponentPicker(opponent, level).toString();
    submit.textContent = submitLabel(opponent);
  };
  opponentRoot.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLElement>('[data-action]');
    const value = target?.dataset['value'];
    if (target?.dataset['action'] === 'opponent' && OPPONENTS.includes(value as Opponent)) {
      opponent = value as Opponent;
      save('opponent', opponent);
    } else if (
      target?.dataset['action'] === 'bot-level' &&
      BOT_LEVELS.includes(value as BotLevel)
    ) {
      level = value as BotLevel;
      save('bot-level', level);
    } else return;
    renderOpponent();
  });
  renderOpponent();

  const render = () => {
    root.innerHTML = settingsForm({
      editable: true,
      settings,
      timerCustomOpen: customOpen,
    }).toString();
  };
  render();

  const onSettings = (event: Event) => {
    const change = settingsEvent(event, settings);
    if (!change) return;
    if (change.type === 'preview') {
      const out = $('.timer-output', root);
      if (out) out.textContent = change.label;
      return;
    }
    if ((event.target as Element).closest('[data-action="timer-custom"]')) customOpen = true;
    if (change.type === 'change') {
      settings = normalizeSettings(change.settings, settings);
      // Picking a preset closes the custom slider
      if ((event.target as Element).closest('[data-setting="turnSeconds"]')) customOpen = false;
      save(SETTINGS_KEY, JSON.stringify(settings));
    }
    render();
  };
  root.addEventListener('click', onSettings);
  root.addEventListener('input', onSettings);
  root.addEventListener('change', onSettings);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void (async () => {
      const name = nameInput.value.trim();
      if (!name) {
        errorEl.textContent = 'Введите имя';
        errorEl.hidden = false;
        nameInput.focus();
        return;
      }
      const button = form.querySelector('button[type="submit"]') as HTMLButtonElement;
      button.disabled = true;
      try {
        save('name', name);
        const { id } = await post<{ id: string }>('games/create', {
          bot: opponent === 'bot' ? level : null,
          name,
          settings,
        });
        location.href = `/g/${id}`;
      } catch (err) {
        errorEl.textContent = errorText(err);
        errorEl.hidden = false;
        button.disabled = false;
      }
    })();
  });
};

import { formatTurnSeconds, TURN_SECONDS_PRESETS, TURN_SECONDS_STEPS } from '../game/settings.ts';
import type { GameSettings } from '../types/game/settings.ts';
import type { HtmlValue, SafeHtml } from '../utils/html.ts';
import { cls, html } from '../utils/html.ts';

type Option<T> = { hint?: string; label: string; value: T };

/** Segmented choice; clicks are handled by the client via data-setting/data-value */
const choice = <T extends string | number | boolean>(
  name: keyof GameSettings,
  title: string,
  current: T,
  options: Option<T>[],
  editable: boolean
): SafeHtml => html`
  <div class="setting">
    <div class="setting-title">${title}</div>
    <div class="segmented" role="radiogroup" aria-label="${title}">
      ${options.map(
        (o) =>
          html`<button
            type="button"
            role="radio"
            class="${cls({ active: o.value === current, segment: true })}"
            aria-checked="${o.value === current ? 'true' : 'false'}"
            data-action="setting"
            data-setting="${name}"
            data-value="${JSON.stringify(o.value)}"
            ${editable ? '' : 'disabled'}
          >
            <span class="segment-label">${o.label}</span>
            ${o.hint ? html`<span class="segment-hint">${o.hint}</span>` : null}
          </button>`
      )}
    </div>
  </div>
`;

/** Index of the slider step closest to the value */
export const turnStepIndex = (seconds: number): number => {
  let best = 0;
  TURN_SECONDS_STEPS.forEach((s, i) => {
    if (Math.abs(s - seconds) < Math.abs(TURN_SECONDS_STEPS[best]! - seconds)) best = i;
  });
  return best;
};

const timer = (turnSeconds: number | null, editable: boolean, customOpen: boolean): SafeHtml => {
  const isPreset = turnSeconds === null || TURN_SECONDS_PRESETS.includes(turnSeconds);
  const showCustom = customOpen || !isPreset;
  const chip = (value: number | null, label: string): HtmlValue =>
    html`<button
      type="button"
      class="${cls({ active: !showCustom && value === turnSeconds, chip: true })}"
      data-action="setting"
      data-setting="turnSeconds"
      data-value="${JSON.stringify(value)}"
      ${editable ? '' : 'disabled'}
    >
      ${label}
    </button>`;
  const index = turnStepIndex(turnSeconds ?? 60);
  return html`
    <div class="setting">
      <div class="setting-title">
        Время на ход <span class="setting-value">${formatTurnSeconds(turnSeconds)}</span>
      </div>
      <div class="chips">
        ${chip(null, 'Без лимита')}
        ${TURN_SECONDS_PRESETS.map((s) => chip(s, formatTurnSeconds(s)))}
        <button
          type="button"
          class="${cls({ active: showCustom, chip: true })}"
          data-action="timer-custom"
          ${editable ? '' : 'disabled'}
        >
          Своё
        </button>
      </div>
      ${
        showCustom && editable
          ? html`<div class="timer-custom">
              <button
                type="button"
                class="icon-btn"
                data-action="timer-step"
                data-delta="-1"
                aria-label="Меньше"
              >
                −
              </button>
              <input
                type="range"
                class="timer-range"
                min="0"
                max="${TURN_SECONDS_STEPS.length - 1}"
                step="1"
                value="${index}"
                data-action="timer-range"
                aria-label="Время на ход"
              />
              <button
                type="button"
                class="icon-btn"
                data-action="timer-step"
                data-delta="1"
                aria-label="Больше"
              >
                +
              </button>
              <output class="timer-output">${formatTurnSeconds(TURN_SECONDS_STEPS[index]!)}</output>
            </div>`
          : null
      }
    </div>
  `;
};

export type SettingsFormProps = {
  editable: boolean;
  settings: GameSettings;
  timerCustomOpen: boolean;
};

export const settingsForm = ({
  editable,
  settings,
  timerCustomOpen,
}: SettingsFormProps): SafeHtml => html`
  <div class="settings" data-settings>
    ${choice(
      'mode',
      'Режим',
      settings.mode,
      [
        {
          hint: 'Фишки в разные места и вплотную, все касания — слова',
          label: 'Обычный',
          value: 'normal',
        },
        {
          hint: 'Одно слово за ход, пересекает уже выложенные',
          label: 'Кроссворд',
          value: 'crossword',
        },
      ],
      editable
    )}
    ${timer(settings.turnSeconds, editable, timerCustomOpen)}
    ${choice(
      'startWord',
      'Начальное слово',
      settings.startWord,
      [
        { hint: 'Первый ход через центр', label: 'Без', value: false },
        { hint: '6–7 букв в центре доски', label: 'Со словом', value: true },
      ],
      editable
    )}
    ${choice(
      'bonuses',
      'Бонусные клетки',
      settings.bonuses,
      [
        { hint: '×2 и ×3 для букв и слов', label: 'Есть', value: true },
        { label: 'Нет', value: false },
      ],
      editable
    )}
    ${choice(
      'jokers',
      'Пустые фишки (джокеры)',
      settings.jokers,
      [
        { hint: '3 фишки, любая буква', label: 'Есть', value: true },
        { label: 'Нет', value: false },
      ],
      editable
    )}
    ${choice(
      'allTilesBonus',
      'Бонус за все 7 фишек',
      settings.allTilesBonus,
      [
        { label: '+15 очков', value: 15 },
        { label: 'Нет', value: 0 },
      ],
      editable
    )}
  </div>
`;

/** One-line summary for the game sidebar */
export const settingsSummary = (s: GameSettings): string =>
  [
    s.mode === 'crossword' ? 'Кроссворд' : 'Обычный',
    s.turnSeconds === null ? 'без таймера' : `${formatTurnSeconds(s.turnSeconds)} на ход`,
    s.bonuses ? 'с бонусами' : 'без бонусов',
    s.jokers ? 'с джокерами' : 'без джокеров',
    s.allTilesBonus ? `+${s.allTilesBonus} за 7 фишек` : null,
  ]
    .filter(Boolean)
    .join(' · ');

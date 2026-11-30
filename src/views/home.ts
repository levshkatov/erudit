import type { BotLevel } from '../types/game/bot.ts';
import type { GameSettings } from '../types/game/settings.ts';
import type { SafeHtml } from '../utils/html.ts';
import { cls, html } from '../utils/html.ts';
import { header, layout } from './layout.ts';
import { settingsForm } from './settings.ts';

export const OPPONENTS = ['friend', 'bot'] as const;
export type Opponent = (typeof OPPONENTS)[number];

const segment = (action: string, value: string, active: boolean, label: string, hint: string) =>
  html`<button
    type="button"
    role="radio"
    class="${cls({ active, segment: true })}"
    aria-checked="${active ? 'true' : 'false'}"
    data-action="${action}"
    data-value="${value}"
  >
    <span class="segment-label">${label}</span>
    <span class="segment-hint">${hint}</span>
  </button>`;

/** Who to play with; the client re-renders it on clicks */
export const opponentPicker = (opponent: Opponent, level: BotLevel): SafeHtml => html`
  <div class="settings">
    <div class="setting">
      <div class="setting-title">Соперник</div>
      <div class="segmented" role="radiogroup" aria-label="Соперник">
        ${segment('opponent', 'friend', opponent === 'friend', 'Друг', 'Отправите ему ссылку')}
        ${segment('opponent', 'bot', opponent === 'bot', 'Компьютер', 'Игра начнётся сразу')}
      </div>
    </div>
    ${
      opponent === 'bot'
        ? html`<div class="setting">
            <div class="setting-title">Уровень компьютера</div>
            <div class="segmented" role="radiogroup" aria-label="Уровень компьютера">
              ${segment('bot-level', 'easy', level === 'easy', 'Лёгкий', 'Простые слова')}
              ${segment('bot-level', 'medium', level === 'medium', 'Средний', 'Играет неплохо')}
              ${segment('bot-level', 'hard', level === 'hard', 'Сложный', 'Ищет лучший ход')}
            </div>
          </div>`
        : null
    }
  </div>
`;

export const submitLabel = (opponent: Opponent): string =>
  opponent === 'bot' ? 'Начать игру' : 'Создать игру';

export const homePage = (assetVersion: string, settings: GameSettings): string =>
  layout({
    assetVersion,
    body: html`
      ${header()}
      <main class="page narrow">
        <section class="hero">
          <h1>Эрудит</h1>
          <p>Составляйте слова и играйте с друзьями по ссылке или с компьютером</p>
        </section>
        <form class="card stack" data-form="create" novalidate>
          <label class="field">
            <span class="field-label">Ваше имя</span>
            <input
              name="name"
              class="input"
              maxlength="20"
              autocomplete="nickname"
              placeholder="Например, Аня"
              required
            />
          </label>
          <div data-opponent-root>${opponentPicker('friend', 'medium')}</div>
          <div class="card-section">
            <h2 class="section-title">Настройки игры</h2>
            <div data-settings-root>
              ${settingsForm({ editable: true, settings, timerCustomOpen: false })}
            </div>
          </div>
          <p class="form-error" data-error hidden></p>
          <button type="submit" class="btn btn-primary btn-wide" data-submit>
            ${submitLabel('friend')}
          </button>
        </form>
      </main>
    `,
    data: { settings },
    page: 'home',
    title: 'Эрудит — игра в слова',
  });

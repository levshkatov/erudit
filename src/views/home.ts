import type { GameSettings } from '../types/game/settings.ts';
import { html } from '../utils/html.ts';
import { header, layout } from './layout.ts';
import { settingsForm } from './settings.ts';

export const homePage = (assetVersion: string, settings: GameSettings): string =>
  layout({
    assetVersion,
    body: html`
      ${header()}
      <main class="page narrow">
        <section class="hero">
          <h1>Эрудит</h1>
          <p>Составляйте слова и играйте с друзьями по ссылке</p>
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
          <div class="card-section">
            <h2 class="section-title">Настройки игры</h2>
            <div data-settings-root>
              ${settingsForm({ editable: true, settings, timerCustomOpen: false })}
            </div>
          </div>
          <p class="form-error" data-error hidden></p>
          <button type="submit" class="btn btn-primary btn-wide">Создать игру</button>
        </form>
        <p class="muted center small">
          После создания отправьте ссылку другу: он введёт имя и попадёт в игру
        </p>
      </main>
    `,
    data: { settings },
    page: 'home',
    title: 'Эрудит — игра в слова с друзьями',
  });

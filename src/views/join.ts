import type { GameView } from '../types/game/view.ts';
import { html } from '../utils/html.ts';
import { header, layout } from './layout.ts';
import { settingsSummary } from './settings.ts';

export const joinPage = (assetVersion: string, view: GameView): string => {
  const host = view.players.find((p) => p.id === view.hostId);
  return layout({
    assetVersion,
    body: html`
      ${header()}
      <main class="page narrow">
        <section class="hero">
          <h1>Эрудит</h1>
          <p>${host ? html`<b>${host.name}</b> зовёт вас в игру` : 'Вас зовут в игру'}</p>
        </section>
        <form class="card stack" data-form="join" novalidate>
          <label class="field">
            <span class="field-label">Ваше имя</span>
            <input
              name="name"
              class="input"
              maxlength="20"
              autocomplete="nickname"
              placeholder="Например, Боря"
              required
            />
          </label>
          <p class="muted small">${settingsSummary(view.settings)}</p>
          <p class="form-error" data-error hidden></p>
          <button type="submit" class="btn btn-primary btn-wide">Войти в игру</button>
        </form>
      </main>
    `,
    data: { id: view.id },
    page: 'join',
    title: 'Приглашение в Эрудит',
  });
};

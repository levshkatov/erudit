import { html } from '../utils/html.ts';
import { header, layout } from './layout.ts';

export const messagePage = (assetVersion: string, title: string, text: string): string =>
  layout({
    assetVersion,
    body: html`
      ${header()}
      <main class="page narrow">
        <section class="hero">
          <h1>${title}</h1>
          <p>${text}</p>
        </section>
        <a class="btn btn-primary btn-wide" href="/">Новая игра</a>
      </main>
    `,
    page: 'error',
    title: `${title} · Эрудит`,
  });

export const notFoundPage = (assetVersion: string): string =>
  messagePage(assetVersion, 'Не найдено', 'Такой страницы или игры нет. Проверьте ссылку.');

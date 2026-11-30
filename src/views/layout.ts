import type { HtmlValue } from '../utils/html.ts';
import { html, jsonScript } from '../utils/html.ts';

export const PAGES = ['home', 'game', 'join', 'error'] as const;
/** Which client module to start on the page */
export type PageName = (typeof PAGES)[number];

export type LayoutProps = {
  assetVersion: string;
  body: HtmlValue;
  /** Initial data for the client, embedded as JSON */
  data?: unknown;
  description?: string;
  page: PageName;
  title: string;
};

export const header = (right: HtmlValue = null) => html`
  <header class="topbar">
    <a class="logo" href="/">Эрудит</a>
    <div class="topbar-right">${right}</div>
  </header>
`;

export const layout = ({
  assetVersion,
  body,
  data,
  description,
  page,
  title,
}: LayoutProps): string =>
  html`<!doctype html>
    <html lang="ru">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content="#f5efe4" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#1c1814" media="(prefers-color-scheme: dark)" />
        <meta
          name="description"
          content="${description ?? 'Эрудит онлайн: игра в слова с друзьями по ссылке'}"
        />
        <title>${title}</title>
        <link rel="icon" href="/static/favicon.svg?v=${assetVersion}" type="image/svg+xml" />
        <link rel="stylesheet" href="/static/styles.css?v=${assetVersion}" />
        <script type="module" src="/static/app.js?v=${assetVersion}"></script>
      </head>
      <body data-page="${page}">
        ${body}
        ${
          data === undefined
            ? null
            : html`<script type="application/json" id="page-data">
                ${jsonScript(data)}
              </script>`
        }
      </body>
    </html>`.toString();

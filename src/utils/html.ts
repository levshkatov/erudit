/**
 * Minimal HTML templating: html`<p>${text}</p>` escapes every interpolated value except other
 * html`` fragments and raw(). Arrays are joined. null/undefined/false render nothing.
 * Pure: shared by the server (SSR) and the browser client.
 */
export class SafeHtml {
  readonly value: string;

  constructor(value: string) {
    this.value = value;
  }

  toString(): string {
    return this.value;
  }
}

const ESCAPES: Record<string, string> = {
  '"': '&quot;',
  '&': '&amp;',
  "'": '&#39;',
  '<': '&lt;',
  '>': '&gt;',
};

export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (ch) => ESCAPES[ch]!);

export type HtmlValue = SafeHtml | string | number | boolean | null | undefined | HtmlValue[];

const render = (value: HtmlValue): string => {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeHtml(String(value));
};

export const html = (strings: TemplateStringsArray, ...values: HtmlValue[]): SafeHtml =>
  new SafeHtml(
    strings.reduce((out, s, i) => out + s + (i < values.length ? render(values[i]) : ''), '')
  );

/** Trusted markup, inserted as is */
export const raw = (s: string): SafeHtml => new SafeHtml(s);

/** class="a b" from a map of conditions */
export const cls = (classes: Record<string, boolean | null | undefined>): string =>
  Object.entries(classes)
    .filter(([, on]) => on)
    .map(([name]) => name)
    .join(' ');

/** JSON for <script type="application/json">: escapes "<" so "</script>" can't break out */
export const jsonScript = (data: unknown): SafeHtml =>
  raw(JSON.stringify(data).replace(/</g, '\\u003c'));

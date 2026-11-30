export const $ = <T extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document
): T | null => root.querySelector<T>(selector);

/** Closest element with data-action, starting from the event target */
export const actionTarget = (event: Event): HTMLElement | null =>
  (event.target as Element | null)?.closest<HTMLElement>('[data-action]') ?? null;

export const pageData = <T>(): T | null => {
  const el = document.getElementById('page-data');
  return el?.textContent ? (JSON.parse(el.textContent) as T) : null;
};

export const showToast = (text: string, ms = 2500): void => {
  // One toast at a time: a new one replaces the previous
  for (const old of document.querySelectorAll('body > .toast')) old.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = text;
  document.body.append(el);
  setTimeout(() => el.remove(), ms);
};

export const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older Safari / insecure context fallback
    const input = document.createElement('textarea');
    input.value = text;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.append(input);
    input.select();
    const ok = document.execCommand('copy');
    input.remove();
    return ok;
  }
};

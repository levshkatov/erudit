import { errorText, post } from './api.ts';
import { $, pageData } from './dom.ts';
import { load, save } from './storage.ts';

export const initJoin = (): void => {
  const form = $<HTMLFormElement>('[data-form="join"]')!;
  const errorEl = $('[data-error]')!;
  const nameInput = form.elements.namedItem('name') as HTMLInputElement;
  const id = pageData<{ id: string }>()!.id;
  nameInput.value = load('name') ?? '';

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void (async () => {
      const name = nameInput.value.trim();
      if (!name) {
        errorEl.textContent = 'Введите имя';
        errorEl.hidden = false;
        return;
      }
      const button = form.querySelector('button[type="submit"]') as HTMLButtonElement;
      button.disabled = true;
      try {
        save('name', name);
        await post('games/join', { id, name });
        location.reload();
      } catch (err) {
        errorEl.textContent = errorText(err);
        errorEl.hidden = false;
        button.disabled = false;
      }
    })();
  });
};

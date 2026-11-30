/** localStorage can throw (private mode, blocked storage): never let it break the page */
export const load = (key: string): string | null => {
  try {
    return localStorage.getItem(`erudit:${key}`);
  } catch {
    return null;
  }
};

export const save = (key: string, value: string): void => {
  try {
    localStorage.setItem(`erudit:${key}`, value);
  } catch {
    // ignore
  }
};

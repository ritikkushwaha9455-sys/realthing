// "Remember me": when it's off, the login session lives in sessionStorage and ends
// when the browser closes. When it's on (the default), it lives in localStorage.
const REMEMBER_KEY = 'realfeed.remember';

function attempt<T>(task: () => T, fallback: T): T {
  try {
    return task();
  } catch {
    return fallback; // Storage can be blocked (private mode, strict settings).
  }
}

export function setRememberMe(remember: boolean) {
  attempt(() => localStorage.setItem(REMEMBER_KEY, String(remember)), undefined);
}

const shouldRemember = () => attempt(() => localStorage.getItem(REMEMBER_KEY) !== 'false', true);

export const rememberAwareStorage = {
  getItem: (key: string) => attempt(() => sessionStorage.getItem(key) ?? localStorage.getItem(key), null),
  setItem: (key: string, value: string) =>
    attempt(() => {
      const [keep, drop] = shouldRemember() ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
      keep.setItem(key, value);
      drop.removeItem(key);
    }, undefined),
  removeItem: (key: string) =>
    attempt(() => {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }, undefined),
};

import { useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
const KEY = 'realfeed.theme';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

export function getThemePreference(): ThemePreference {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

/** Puts the "dark" class on <html> and updates the browser/phone status-bar colour. */
export function applyTheme(preference = getThemePreference()) {
  const dark = preference === 'dark' || (preference === 'system' && media().matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101010' : '#FFFFFF');
}

/** Follow the phone/computer setting when the preference is "system". */
export function watchSystemTheme() {
  const listener = () => getThemePreference() === 'system' && applyTheme('system');
  media().addEventListener('change', listener);
}

export function useTheme() {
  const [preference, setPreference] = useState<ThemePreference>(getThemePreference);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, preference);
    } catch {
      /* storage blocked: still apply for this visit */
    }
    applyTheme(preference);
  }, [preference]);
  return [preference, setPreference] as const;
}

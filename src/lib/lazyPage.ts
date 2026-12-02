import { lazy, type ComponentType } from 'react';

const RETRY_KEY = 'realfeed.chunk-retry';

/**
 * Load a screen only when it is first opened (smaller first download).
 * If its file is gone because a new version was deployed meanwhile, reload once to get the new version.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<M extends Record<string, ComponentType<any>>, K extends keyof M>(load: () => Promise<M>, name: K) {
  return lazy(async () => {
    try {
      const module = await load();
      try {
        sessionStorage.removeItem(RETRY_KEY);
      } catch {
        /* ignore */
      }
      return { default: module[name] };
    } catch (error) {
      let retried = true;
      try {
        retried = sessionStorage.getItem(RETRY_KEY) === '1';
        if (!retried) sessionStorage.setItem(RETRY_KEY, '1');
      } catch {
        /* ignore */
      }
      if (!retried && navigator.onLine) {
        window.location.reload();
        return new Promise<never>(() => undefined);
      }
      throw error;
    }
  });
}

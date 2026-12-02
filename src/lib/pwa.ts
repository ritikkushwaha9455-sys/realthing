import { useEffect, useReducer } from 'react';

// Installable app support:
//  - Android / desktop Chrome & Edge: the browser's install event, shown as our own "Install" button/banner;
//  - iPhone / iPad: Safari has no install event, so we show "Share → Add to Home Screen" steps;
//  - the service worker (public/sw.js) and "a new version is ready" detection.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const SNOOZE_DAYS = 14;
const KEYS = {
  installSnooze: 'realfeed.install.snooze',
  iosSnooze: 'realfeed.ios-install.snooze',
  installed: 'realfeed.installed',
  visits: 'realfeed.visits',
  visitCounted: 'realfeed.visit-counted',
} as const;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let waitingWorker: ServiceWorker | null = null;
let updateRequested = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

// Browser storage can be missing or blocked (private mode, strict settings): never let that break the app.
function read(storage: 'local' | 'session', key: string) {
  try {
    return (storage === 'local' ? localStorage : sessionStorage).getItem(key);
  } catch {
    return null;
  }
}
function write(storage: 'local' | 'session', key: string, value: string) {
  try {
    (storage === 'local' ? localStorage : sessionStorage).setItem(key, value);
  } catch {
    /* ignore */
  }
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: minimal-ui)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** iPhone, iPod or iPad (iPadOS says "Macintosh" but has a touch screen). */
export const isIOSDevice = () =>
  /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** In-app browsers (Instagram, Facebook, …) can't add to the Home Screen. */
const isInAppBrowser = () => /FBAN|FBAV|Instagram|Line\/|Snapchat|GSA\//i.test(navigator.userAgent);

const snoozed = (key: string) => Number(read('local', key) ?? 0) > Date.now();
const snooze = (key: string) => {
  write('local', key, String(Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000));
  notify();
};

function setWaiting(worker: ServiceWorker) {
  waitingWorker = worker;
  notify();
}

function watchForUpdates(registration: ServiceWorkerRegistration) {
  // Only an update when a worker already controls this page (the very first install isn't an "update").
  if (registration.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) setWaiting(worker);
    });
  });

  // Look for a new version when the app comes back to the foreground (at most every 30 minutes) and every hour.
  let lastCheck = Date.now();
  const check = () => {
    if (Date.now() - lastCheck < 30 * 60 * 1000) return;
    lastCheck = Date.now();
    registration.update().catch(() => undefined);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  window.setInterval(check, 60 * 60 * 1000);
}

export function initPwa() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // we show our own "Install" banner/button instead of the browser's mini bar
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    write('local', KEYS.installed, '1');
    notify();
  });

  // Count visits (once per browser session) so the iPhone tip only shows to people who come back.
  if (!read('session', KEYS.visitCounted)) {
    write('session', KEYS.visitCounted, '1');
    write('local', KEYS.visits, String(Number(read('local', KEYS.visits) ?? 0) + 1));
  }

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // The new version took over after "Refresh": reload once to run its code.
      if (!updateRequested) return;
      updateRequested = false;
      window.location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then(watchForUpdates)
        .catch((error) => console.debug('Service worker not registered', error));
    });
  }
}

/** Switch to the new version that is waiting (the page reloads when it takes over). */
export function applyUpdate() {
  if (!waitingWorker) {
    window.location.reload();
    return;
  }
  updateRequested = true;
  waitingWorker.postMessage('SKIP_WAITING');
  // Fallback: if the new worker doesn't take over within 3s, reload anyway (pages are always fetched fresh).
  window.setTimeout(() => {
    if (updateRequested) window.location.reload();
  }, 3000);
}

export function dismissUpdate() {
  waitingWorker = null;
  notify();
}

export function useInstallApp() {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    listeners.add(rerender);
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  const standalone = isStandalone();
  const ios = isIOSDevice();
  return {
    /** The browser can show its install dialog right now. */
    canInstall: Boolean(deferredPrompt) && !standalone,
    /** Already opened as an installed app. */
    installed: standalone,
    isIOS: ios,
    /** Show the Android/desktop install banner (not dismissed in the last 14 days). */
    showInstallBanner: Boolean(deferredPrompt) && !standalone && !snoozed(KEYS.installSnooze),
    /** Show the iPhone "Add to Home Screen" tip: Safari-type browser, 2nd+ visit, not dismissed recently. */
    showIOSGuide:
      ios &&
      !standalone &&
      !isInAppBrowser() &&
      read('local', KEYS.installed) !== '1' &&
      Number(read('local', KEYS.visits) ?? 0) >= 2 &&
      !snoozed(KEYS.iosSnooze),
    /** A new version of Realfeed is ready. */
    updateReady: Boolean(waitingWorker),
    async install() {
      if (!deferredPrompt) return false;
      const promptEvent = deferredPrompt;
      deferredPrompt = null; // the browser allows each prompt to be shown only once
      notify();
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') write('local', KEYS.installed, '1');
      else snooze(KEYS.installSnooze);
      return outcome === 'accepted';
    },
    dismissInstall: () => snooze(KEYS.installSnooze),
    dismissIOSGuide: () => snooze(KEYS.iosSnooze),
  };
}

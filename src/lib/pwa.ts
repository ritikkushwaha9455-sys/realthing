import { useEffect, useReducer } from 'react';

// Installing Realfeed as an app.
//  - Chrome / Edge / Samsung Internet (Android, computers): the browser hands us an install event
//    (`beforeinstallprompt`). We keep it and open the browser's real install dialog only when the
//    person taps Install. Browsers decide when this event is available (Chrome: after the person has
//    tapped the page and spent a little time on it; never when already installed).
//  - iPhone / iPad and browsers without that event: we show the exact menu steps for that browser.
//  - The service worker (public/sw.js) and "a new version is ready" detection.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const SNOOZE_DAYS = 14;
const KEYS = {
  bannerSnooze: 'realfeed.install.snooze',
  bannerHiddenThisVisit: 'realfeed.install.hidden',
  installed: 'realfeed.installed',
} as const;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let relatedInstalled = false;
let guideOpen = false;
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
function write(storage: 'local' | 'session', key: string, value: string | null) {
  try {
    const store = storage === 'local' ? localStorage : sessionStorage;
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- which device / browser

export type Platform = 'ios' | 'android' | 'desktop';
export type BrowserKind = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'opera' | 'inapp' | 'other';
export interface BrowserInfo {
  platform: Platform;
  browser: BrowserKind;
  /** iOS / Safari version as major*100 + minor (e.g. 1604 = 16.4); 0 when unknown. */
  version: number;
}

export function detectBrowser(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints || 0): BrowserInfo {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1); // iPadOS says "Macintosh"
  const platform: Platform = ios ? 'ios' : /Android/i.test(ua) ? 'android' : 'desktop';
  // Apps that open links inside themselves can't add to the Home Screen (Instagram, Facebook, Snapchat, …).
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|LinkedInApp|MicroMessenger|GSA\/|\bwv\)/i.test(ua);
  let browser: BrowserKind = 'other';
  if (inApp) browser = 'inapp';
  else if (/SamsungBrowser/i.test(ua)) browser = 'samsung';
  else if (/EdgA|EdgiOS|Edg\//i.test(ua)) browser = 'edge';
  else if (/OPR\/|OPiOS|OPT\//i.test(ua)) browser = 'opera';
  else if (/FxiOS|Firefox\//i.test(ua)) browser = 'firefox';
  else if (/CriOS|Chrome\//i.test(ua)) browser = 'chrome';
  else if (/Safari\//i.test(ua)) browser = 'safari';
  const toNumber = (match: RegExpMatchArray | null) => (match ? Number(match[1]) * 100 + Number(match[2] || 0) : 0);
  // iOS 26 Safari keeps "OS 18_x" in its user agent but reports Version/26.x, so take the larger one.
  const version = Math.max(toNumber(ua.match(/OS (\d+)[._](\d+)/)), toNumber(ua.match(/Version\/(\d+)\.(\d+)/)));
  return { platform, browser, version };
}

/** We can explain how to install in this browser (or it hands us an install event). */
export function canGuide(info: BrowserInfo) {
  if (info.platform !== 'desktop') return true; // phones: every browser has a way (in-app browsers: "open in Safari/Chrome")
  if (info.browser === 'chrome' || info.browser === 'edge') return true;
  if (info.browser === 'safari') return info.version >= 1700; // Safari 17+: File → Add to Dock
  return false; // Firefox and others on computers can't install websites as apps
}

// ---------------------------------------------------------------- installed?

export const isStandalone = () =>
  ['standalone', 'minimal-ui', 'fullscreen', 'window-controls-overlay'].some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches) ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true ||
  /RealfeedApp\//.test(navigator.userAgent); // the Realfeed Android app

/** iPhone, iPod or iPad (iPadOS says "Macintosh" but has a touch screen). */
export const isIOSDevice = () => detectBrowser().platform === 'ios';

const isInstalled = () => isStandalone() || relatedInstalled || read('local', KEYS.installed) === '1';

// ---------------------------------------------------------------- service worker updates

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
    // Keep the event; the browser's dialog opens only when the person taps one of our Install buttons.
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    write('local', KEYS.installed, null); // the browser only offers this when the app isn't installed
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    write('local', KEYS.installed, '1');
    guideOpen = false;
    notify();
  });

  // Chrome on Android (and some computers) can tell us the app is already installed.
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  nav
    .getInstalledRelatedApps?.()
    .then((apps) => {
      relatedInstalled = apps.length > 0;
      if (relatedInstalled) notify();
    })
    .catch(() => undefined);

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

// ---------------------------------------------------------------- install actions

const snoozeBanner = () => write('local', KEYS.bannerSnooze, String(Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000));
const bannerSnoozed = () => Number(read('local', KEYS.bannerSnooze) ?? 0) > Date.now();

export function openInstallGuide() {
  guideOpen = true;
  notify();
}
export function closeInstallGuide() {
  guideOpen = false;
  notify();
}

/**
 * The Install buttons: opens the browser's own install dialog when it offered one,
 * otherwise the step-by-step guide for this browser.
 */
export async function startInstall(): Promise<'accepted' | 'dismissed' | 'guide'> {
  write('session', KEYS.bannerHiddenThisVisit, '1'); // the floating banner has done its job for this visit
  if (!deferredPrompt) {
    openInstallGuide();
    return 'guide';
  }
  const promptEvent = deferredPrompt;
  deferredPrompt = null; // each install event can be used only once
  notify();
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') write('local', KEYS.installed, '1');
    else snoozeBanner();
    notify();
    return outcome;
  } catch {
    openInstallGuide();
    return 'guide';
  }
}

/** "×" / "Not now" on the floating banner: hidden for 14 days (the header button stays). */
export function dismissInstallBanner() {
  snoozeBanner();
  write('session', KEYS.bannerHiddenThisVisit, '1');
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

  const info = detectBrowser();
  const installed = isInstalled();
  const native = Boolean(deferredPrompt) && !installed;
  const guidable = canGuide(info);
  return {
    info,
    /** The browser's own install dialog is ready. */
    canInstall: native,
    /** Running as the installed app, or the browser told us it's installed. */
    installed,
    /** Opened as the installed app right now. */
    standalone: isStandalone(),
    isIOS: info.platform === 'ios',
    /** Header "Install App" button: anyone not using the installed app, where installing is possible. */
    showInstallButton: !installed && (native || guidable),
    /** Floating banner: phones (native dialog or steps) and computers with the native dialog; not after "×" (14 days). */
    showInstallBanner:
      !installed && !bannerSnoozed() && read('session', KEYS.bannerHiddenThisVisit) !== '1' && (native || info.platform !== 'desktop'),
    guideOpen,
    /** A new version of Realfeed is ready. */
    updateReady: Boolean(waitingWorker),
    /** Native dialog when available; returns true when the person accepted. (Used by the sidebar.) */
    async install() {
      return (await startInstall()) === 'accepted';
    },
    startInstall,
    dismissInstall: dismissInstallBanner,
  };
}

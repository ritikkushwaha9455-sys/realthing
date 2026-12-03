// The Realfeed Android app shows this same website inside the app and adds a small bridge
// (window.RealfeedAndroid, android/app/src/main/java/sbs/realfeed/app/Bridge.java) for the things a
// website can't do: ring like a real phone call, and Google sign-in through the browser.

export interface AndroidBridge {
  version(): string;
  pushToken(): string;
  notificationsAllowed(): boolean;
  fullScreenAllowed(): boolean;
  requestNotifications(): void;
  openFullScreenSettings(): void;
  openAppSettings(): void;
  signInExternally(url: string, next: string): void;
  clearCall(callId: string): void;
}

/** Where the website offers the app (the APK is copied here on every deploy once it has been built). */
export const ANDROID_APK_URL = '/download/realfeed.apk';
/** Google sends people back here after "Continue with Google" in the app. */
export const ANDROID_AUTH_REDIRECT = 'sbs.realfeed.app://auth-callback';

export function androidApp(): AndroidBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as Window & { RealfeedAndroid?: AndroidBridge }).RealfeedAndroid;
  return bridge && typeof bridge.pushToken === 'function' ? bridge : null;
}

/** Running inside the Realfeed Android app. */
export const inAndroidApp = () => Boolean(androidApp()) || (typeof navigator !== 'undefined' && /RealfeedApp\//.test(navigator.userAgent));

/** Is the APK on the website yet? (checked once) */
let apkCheck: Promise<boolean> | null = null;
export function androidAppAvailable(): Promise<boolean> {
  apkCheck ??= fetch(ANDROID_APK_URL, { method: 'HEAD', cache: 'no-store' })
    .then((response) => response.ok && !(response.headers.get('content-type') ?? '').includes('text/html'))
    .catch(() => false);
  return apkCheck;
}

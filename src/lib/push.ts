// Phone notifications (Web Push) for calls and new messages, even when Realfeed is closed.
// The `push` Edge Function sends them (supabase/functions/push); the service worker shows them
// (public/sw.js). Nothing here is secret: the VAPID public key is public by design.
import { useEffect, useState } from 'react';
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from './supabase';
import { detectBrowser, isStandalone } from './pwa';

export type PushState =
  | 'checking'
  | 'unsupported' // this browser can't do it
  | 'needs-install' // iPhone / iPad: only works from the Home Screen app
  | 'not-setup' // the push function isn't deployed yet (admin: npm run setup:push)
  | 'denied' // blocked in the browser's site settings
  | 'off'
  | 'on';

const FUNCTION_URL = SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/push` : '';
const OWNER_KEY = 'realfeed-push-user';
let keyPromise: Promise<string | null> | null = null;
let setUp: boolean | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Boolean(FUNCTION_URL);

/** The server's public key (null when notifications aren't set up on the server yet). */
export function pushPublicKey(): Promise<string | null> {
  if (!FUNCTION_URL) return Promise.resolve(null);
  keyPromise ??= fetch(FUNCTION_URL, { headers: { apikey: SUPABASE_ANON_KEY } })
    .then(async (response) => {
      const body = response.ok ? ((await response.json()) as { publicKey?: string }) : null;
      setUp = Boolean(body?.publicKey);
      return body?.publicKey ?? null;
    })
    .catch(() => {
      keyPromise = null; // offline: try again later
      return null;
    });
  return keyPromise;
}

function keyBytes(base64url: string) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a) return false;
  const view = new Uint8Array(a);
  return view.length === b.length && view.every((value, i) => value === b[i]);
};

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  if (!existing) {
    // First visit: the worker registers on page load; wait for it a little.
    return Promise.race([navigator.serviceWorker.ready, new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 6000))]);
  }
  // A newer version is waiting: let it take over now, it is the one that can show calls.
  existing.waiting?.postMessage('SKIP_WAITING');
  return existing;
}

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return detectBrowser().platform === 'ios' && !isStandalone() ? 'needs-install' : 'unsupported';
  if (detectBrowser().platform === 'ios' && !isStandalone()) return 'needs-install';
  if (Notification.permission === 'denied') return 'denied';
  const key = await pushPublicKey();
  if (!key) return setUp === false ? 'not-setup' : 'off'; // offline: show the button, it tries again
  const reg = await registration();
  if (!reg) return 'unsupported';
  const sub = await reg.pushManager.getSubscription().catch(() => null);
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

async function save(sub: PushSubscription, userId: string) {
  const json = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_user_agent: navigator.userAgent.slice(0, 300),
  });
  if (error) throw error;
  try {
    localStorage.setItem(OWNER_KEY, userId);
  } catch {
    /* private mode */
  }
}

async function subscribe(reg: ServiceWorkerRegistration, key: string) {
  const wanted = keyBytes(key);
  const current = await reg.pushManager.getSubscription().catch(() => null);
  if (current && sameKey(current.options.applicationServerKey, wanted)) return current;
  if (current) await current.unsubscribe().catch(() => undefined); // made with an older key
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
}

/** "Turn on": asks the browser, then registers this device. Call it straight from a tap. */
export async function enablePush(userId: string): Promise<PushState> {
  if (!pushSupported()) return getPushState();
  // Ask first, while the tap still counts (Safari needs that).
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') {
    changed();
    return permission === 'denied' ? 'denied' : 'off';
  }
  const key = await pushPublicKey();
  if (!key) {
    if (setUp === false) return 'not-setup';
    throw new Error('No internet connection. Try again.');
  }
  const reg = await registration();
  if (!reg) throw new Error('The app is still loading. Try again in a moment.');
  const sub = await subscribe(reg, key);
  await save(sub, userId);
  changed();
  return 'on';
}

/** "Turn off" (and on log-out): this device stops getting notifications. */
export async function disablePush() {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (!sub) return;
  await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => undefined);
  try {
    localStorage.removeItem(OWNER_KEY);
  } catch {
    /* ignore */
  }
  changed();
}

/** On every app start: keep this device's registration fresh (new key, new person logged in…). */
export async function syncPush(userId: string) {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  if (detectBrowser().platform === 'ios' && !isStandalone()) return;
  const key = await pushPublicKey();
  if (!key) return;
  const reg = await registration();
  if (!reg) return;
  const existing = await reg.pushManager.getSubscription().catch(() => null);
  let owner: string | null = null;
  try {
    owner = localStorage.getItem(OWNER_KEY);
  } catch {
    /* ignore */
  }
  // Only devices where someone turned notifications on (there is a subscription, or they did it before).
  if (!existing && !owner) return;
  try {
    const sub = await subscribe(reg, key);
    await save(sub, userId);
    changed();
  } catch (error) {
    console.debug('Notifications could not be refreshed', error);
  }
}

/** Ask the server to notify the other person (a call that is ringing / was missed, a new message). */
export function notifyPush(kind: 'call' | 'message', id: string) {
  if (!FUNCTION_URL || setUp === false) return;
  try {
    void fetch(FUNCTION_URL, {
      method: 'POST',
      keepalive: true, // still goes out if the page closes right after
      headers: { apikey: SUPABASE_ANON_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'notify', kind, id }),
    })
      .then((response) => {
        if (response.status === 503 || response.status === 404) setUp = false;
      })
      .catch(() => undefined);
  } catch {
    /* ignore */
  }
}

/** Removes a call's ringing notification (answered / declined / ended in the app). */
export async function closeCallNotification(callId: string) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const list = (await reg?.getNotifications({ tag: `call-${callId}` })) ?? [];
    list.forEach((notification) => notification.close());
  } catch {
    /* ignore */
  }
}

/** Current state for the Settings card / prompts; updates when it changes. */
export function usePushState(enabled = true) {
  const [state, setState] = useState<PushState>('checking');
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const read = () => void getPushState().then((next) => alive && setState(next));
    read();
    listeners.add(read);
    const onFocus = () => document.visibilityState === 'visible' && read();
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      alive = false;
      listeners.delete(read);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [enabled]);
  return state;
}

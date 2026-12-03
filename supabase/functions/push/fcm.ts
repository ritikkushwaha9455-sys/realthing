// Firebase Cloud Messaging (HTTP v1) for the Realfeed Android app, with nothing but WebCrypto.
// Data-only, high-priority messages wake the app even when it's closed, so it can show a real
// full-screen ringing call (see android/app/src/main/java/sbs/realfeed/app/PushService.java).

import { b64url } from './webpush.ts';

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const enc = new TextEncoder();
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
let cached: { email: string; token: string; expires: number } | null = null;
let pending: { email: string; promise: Promise<string> } | null = null;

/** The FCM_SERVICE_ACCOUNT_B64 secret (base64 of the Firebase service-account JSON file). */
export function parseServiceAccount(value: string | undefined): ServiceAccount | null {
  if (!value) return null;
  try {
    const text = value.trim().startsWith('{') ? value : atob(value.trim());
    const json = JSON.parse(text) as Partial<ServiceAccount> & { type?: string };
    if (!json.project_id || !json.client_email || !json.private_key) return null;
    return { project_id: json.project_id, client_email: json.client_email, private_key: json.private_key };
  } catch {
    return null;
  }
}

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const base64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const text = atob(base64);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

/** A short-lived Google access token for FCM (cached ~55 minutes, one request at a time). */
export function googleAccessToken(account: ServiceAccount, fetcher: typeof fetch = fetch): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.email === account.client_email && cached.expires > now + 60) return Promise.resolve(cached.token);
  if (pending && pending.email === account.client_email) return pending.promise;
  const promise = fetchAccessToken(account, fetcher, now).finally(() => {
    if (pending?.promise === promise) pending = null;
  });
  pending = { email: account.client_email, promise };
  return promise;
}

async function fetchAccessToken(account: ServiceAccount, fetcher: typeof fetch, now: number): Promise<string> {
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(account.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const header = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = b64url(enc.encode(JSON.stringify({ iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })));
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${header}.${claims}`)));
  const assertion = `${header}.${claims}.${b64url(signature)}`;
  const response = await fetcher(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${assertion}`,
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!response.ok || !body.access_token) throw new Error(`Google sign-in for FCM failed (${response.status} ${body.error ?? ''})`);
  cached = { email: account.client_email, token: body.access_token, expires: now + (body.expires_in ?? 3600) };
  return body.access_token;
}

/**
 * Sends one data message to an Android app token. Resolves with an HTTP-like status:
 * 200 sent · 410 the token is dead (forget it) · anything else: try again another time.
 */
export async function sendFcm(
  account: ServiceAccount,
  token: string,
  data: unknown,
  ttlSeconds: number,
  fetcher: typeof fetch = fetch,
): Promise<number> {
  const access = await googleAccessToken(account, fetcher);
  const response = await fetcher(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        data: { json: JSON.stringify(data) },
        android: { priority: 'HIGH', ttl: `${Math.max(0, Math.floor(ttlSeconds))}s` },
      },
    }),
  });
  if (response.ok) {
    await response.body?.cancel().catch(() => undefined);
    return 200;
  }
  const text = await response.text().catch(() => '');
  if (response.status === 404 || /UNREGISTERED/.test(text)) return 410;
  if (response.status === 400 && /registration token/i.test(text)) return 410;
  if (response.status === 401) cached = null;
  console.error('fcm send failed', response.status, text.slice(0, 200));
  return response.status;
}

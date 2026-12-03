// The `push` Edge Function: rings phones for calls and shows new messages (Web Push).
//
//   GET                                       → { publicKey }   (the app needs it to turn notifications on)
//   POST { action: 'notify', kind, id }       → sends the notification for a call / message, once
//   POST { action: 'decline', call_id, callee_id, token } → "Decline" pressed on a ringing notification
//
// Who gets what is decided in the database (public.push_claim), never by the request: a request can
// only make a real, not-yet-sent notification go out to the people it was meant for, once.
//
// Secrets (set by `npm run setup:push` / `npm run setup:android`, never commit them):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (e.g. https://realfeed.sbs)   → browsers
//   FCM_SERVICE_ACCOUNT_B64 (the Firebase service-account file, base64)              → Android app
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import { parseServiceAccount, sendFcm } from './fcm.ts';
import { sameText, sendPush, sign, type PushTarget, type VapidKeys } from './webpush.ts';

type Env = (name: string) => string | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

type Target = PushTarget & { platform?: 'web' | 'android' };

interface Claim {
  payload: Record<string, unknown> & { type: string; call_id?: string; callee_id?: string };
  targets: Target[];
  ttl: number;
  urgency: 'high' | 'normal';
  topic: string;
}

/** The server-only key: the classic service_role key, or a newer sb_secret_… key. */
function serverKey(env: Env): string {
  const classic = env('SUPABASE_SERVICE_ROLE_KEY');
  if (classic) return classic;
  const single = env('SUPABASE_SECRET_KEY');
  if (single) return single;
  try {
    const all = JSON.parse(env('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    return all.default ?? Object.values(all)[0] ?? '';
  } catch {
    return '';
  }
}

export function createHandler(env: Env, fetcher: typeof fetch = fetch) {
  const supabaseUrl = (env('SUPABASE_URL') ?? '').replace(/\/$/, '');
  const serviceKey = serverKey(env);
  // New-style sb_secret_ keys go in the apikey header only; classic JWT keys in both.
  const authHeaders: Record<string, string> = serviceKey.startsWith('sb_')
    ? { apikey: serviceKey }
    : { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
  const keys: VapidKeys = {
    publicKey: env('VAPID_PUBLIC_KEY') ?? '',
    privateKey: env('VAPID_PRIVATE_KEY') ?? '',
    subject: env('VAPID_SUBJECT') || 'https://realfeed.sbs',
  };
  const ready = Boolean(supabaseUrl && serviceKey && keys.publicKey && keys.privateKey);
  const firebase = parseServiceAccount(env('FCM_SERVICE_ACCOUNT_B64'));
  const declineSecret = `realfeed-decline:${keys.privateKey}`;

  async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const response = await fetcher(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { ...authHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${fn} failed (${response.status}): ${text.slice(0, 200)}`);
    return (text ? JSON.parse(text) : null) as T;
  }

  async function notify(kind: string, id: string) {
    const claim = await rpc<Claim | null>('push_claim', { p_kind: kind, p_ref: id });
    if (!claim || !claim.targets?.length) return { sent: 0, failed: 0 };
    const payload = { ...claim.payload };
    if (payload.type === 'call' && payload.call_id && payload.callee_id) {
      payload.decline = {
        url: `${supabaseUrl}/functions/v1/push`,
        token: await sign(declineSecret, `decline:${payload.call_id}:${payload.callee_id}`),
      };
    }
    const results = await Promise.allSettled(
      claim.targets.map((target) => {
        if (target.platform === 'android') {
          // The Realfeed Android app: a data message that rings full screen.
          if (!firebase) return Promise.resolve(503);
          return sendFcm(firebase, target.endpoint.replace(/^fcm:/, ''), payload, claim.ttl, fetcher);
        }
        return sendPush(target, payload, keys, { ttl: claim.ttl, urgency: claim.urgency, topic: claim.topic }, fetcher);
      }),
    );
    let sent = 0;
    let failed = 0;
    await Promise.all(
      results.map(async (result, i) => {
        const status = result.status === 'fulfilled' ? result.value : 0;
        if (status >= 200 && status < 300) {
          sent++;
          return;
        }
        failed++;
        // 404 / 410: that phone turned notifications off or uninstalled the app. 400/403: the address is broken.
        const android = claim.targets[i].platform === 'android';
        if (status === 404 || status === 410 || (!android && (status === 400 || status === 403))) {
          await rpc('push_forget', { p_endpoint: claim.targets[i].endpoint }).catch(() => undefined);
        } else if (result.status === 'rejected') {
          console.error('push send failed', String(result.reason).slice(0, 200));
        }
      }),
    );
    return { sent, failed };
  }

  return async function handle(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (!ready) return json(503, { error: 'Notifications aren’t set up yet. Run npm run setup:push.' });
    if (request.method === 'GET') return json(200, { publicKey: keys.publicKey, android: Boolean(firebase) });
    if (request.method !== 'POST') return json(405, { error: 'Method not allowed' });

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return json(400, { error: 'Bad request' });
    }

    try {
      if (body.action === 'notify') {
        const kind = body.kind;
        const id = String(body.id ?? '');
        if ((kind !== 'call' && kind !== 'message') || !UUID.test(id)) return json(400, { error: 'Bad request' });
        return json(200, await notify(kind, id));
      }
      if (body.action === 'decline') {
        const callId = String(body.call_id ?? '');
        const callee = String(body.callee_id ?? '');
        const token = String(body.token ?? '');
        if (!UUID.test(callId) || !UUID.test(callee)) return json(400, { error: 'Bad request' });
        const expected = await sign(declineSecret, `decline:${callId}:${callee}`);
        if (!sameText(token, expected)) return json(403, { error: 'Not allowed' });
        const declined = await rpc<boolean>('push_decline_call', { p_call: callId, p_callee: callee });
        return json(200, { declined: Boolean(declined) });
      }
      return json(400, { error: 'Bad request' });
    } catch (error) {
      console.error('push error', String(error).slice(0, 300));
      return json(500, { error: 'Something went wrong' });
    }
  };
}

// Realfeed media Worker — stores and serves photos, videos and audio in Cloudflare R2.
//
//   POST /upload   save a new file (signed-in people only; type, size and permission checked)
//   POST /sign     short-lived links for files the viewer is allowed to see
//   POST /delete   remove files the person is allowed to delete
//   GET  /f/...    the file itself (supports video seeking with Range requests)
//   POST /admin/usage  Cloudflare's own R2 + Worker usage numbers (admins only)
//   GET  /         health check (shows only whether setup is complete, never any secret)
//
// Who may do what is decided by Supabase (public.media_access in supabase/upgrade-r2-media.sql),
// using the person's own login token, so the rules are the same as for Supabase Storage.
// Secrets (set with `wrangler secret put`, never in this file): SUPABASE_URL, SUPABASE_ANON_KEY, MEDIA_SIGNING_KEY,
// and optionally CF_ACCOUNT_ID + CF_ANALYTICS_TOKEN (read-only "Account Analytics" token) for the admin usage numbers.

const MB = 1024 * 1024;
const IMAGES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const RULES = {
  post: { bucket: 'post-media', types: { ...IMAGES, 'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/mpeg': 'mp3' }, max: { image: 5 * MB, video: 50 * MB, audio: 20 * MB } },
  avatar: { bucket: 'avatars', types: IMAGES, max: { image: 2 * MB } },
  story: { bucket: 'stories', types: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' }, max: { image: 10 * MB, video: 50 * MB } },
  chat: { bucket: 'chat-media', types: IMAGES, max: { image: 5 * MB } },
};
const BUCKETS = new Set(['post-media', 'avatars', 'stories', 'chat-media']);
// How long a link works (same as the Supabase signed links before).
const LINK_SECONDS = { 'post-media': 6 * 3600, stories: 3600, 'chat-media': 3600 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_PATH = /^[A-Za-z0-9._/-]{3,300}$/;
const MAX_PATHS = 100;

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    try {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/f/') && (request.method === 'GET' || request.method === 'HEAD')) return await serveFile(request, env, url);
      if (request.method === 'OPTIONS') return cors ? new Response(null, { status: 204, headers: { ...cors, 'access-control-max-age': '86400' } }) : new Response(null, { status: 403 });
      if (url.pathname === '/' && request.method === 'GET') {
        return json(
          {
            ok: true,
            service: 'realfeed-media',
            bucketConnected: Boolean(env.MEDIA),
            secretsSet: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.MEDIA_SIGNING_KEY),
            analyticsSet: Boolean(env.CF_ANALYTICS_TOKEN && env.CF_ACCOUNT_ID),
          },
          200,
          cors ?? {},
        );
      }
      if (request.method !== 'POST') return json({ error: 'Not found.' }, 404, cors ?? {});
      if (request.headers.get('origin') && !cors) return json({ error: 'This website may not use Realfeed media.' }, 403, {});
      if (!env.MEDIA || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.MEDIA_SIGNING_KEY) return json({ error: 'Media storage is not set up yet.' }, 503, cors ?? {});
      if (url.pathname === '/upload') return await upload(request, env, cors ?? {});
      if (url.pathname === '/sign') return await signLinks(request, env, cors ?? {});
      if (url.pathname === '/delete') return await remove(request, env, cors ?? {});
      if (url.pathname === '/admin/usage') return await adminUsage(request, env, cors ?? {});
      return json({ error: 'Not found.' }, 404, cors ?? {});
    } catch (error) {
      console.error('media worker error', error instanceof Error ? error.message : 'unknown');
      return json({ error: 'Something went wrong. Please try again.' }, 500, cors ?? {});
    }
  },
};

// ---------------------------------------------------------------- upload

async function upload(request, env, cors) {
  const token = bearer(request);
  const uid = userIdFromToken(token);
  if (!uid) return json({ error: 'Please log in again.' }, 401, cors);

  const kind = request.headers.get('x-media-kind') ?? '';
  const rule = RULES[kind];
  if (!rule) return json({ error: 'Unknown upload type.' }, 400, cors);
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  const ext = rule.types[type];
  if (!ext) return json({ error: 'That file type isn’t supported.' }, 415, cors);
  const group = type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : 'audio';
  const max = rule.max[group];
  if (Number(request.headers.get('content-length') ?? 0) > max) return json({ error: `That file is too large (max ${max / MB} MB).` }, 413, cors);

  const body = await request.arrayBuffer();
  if (body.byteLength === 0) return json({ error: 'The file is empty.' }, 400, cors);
  if (body.byteLength > max) return json({ error: `That file is too large (max ${max / MB} MB).` }, 413, cors);
  if (!looksLike(type, new Uint8Array(body.slice(0, 16)))) return json({ error: 'That file doesn’t look like a real photo, video or audio file.' }, 415, cors);

  let path;
  if (kind === 'chat') {
    const conversation = request.headers.get('x-chat-conversation') ?? '';
    if (!UUID.test(conversation)) return json({ error: 'Unknown conversation.' }, 400, cors);
    path = `${conversation.toLowerCase()}/${uid}/r2-${crypto.randomUUID()}.${ext}`;
  } else {
    path = `${uid}/r2-${crypto.randomUUID()}.${ext}`;
  }

  // Supabase checks the login token and the permission (own folder, chat member, …).
  const allowed = await mediaAccess(env, token, 'upload', rule.bucket, [path]);
  if (allowed.status) return json({ error: allowed.error }, allowed.status, cors);
  if (!allowed.paths.includes(path)) return json({ error: 'You can’t upload here.' }, 403, cors);

  const key = `${rule.bucket}/${path}`;
  await env.MEDIA.put(key, body, {
    httpMetadata: { contentType: type, cacheControl: rule.bucket === 'avatars' ? 'public, max-age=31536000, immutable' : 'private, max-age=3600' },
    customMetadata: { owner: uid },
  });

  // Keep a record in Supabase (size, type, owner). If that fails, undo the upload so nothing is left half-done.
  const record = await rpc(env, token, 'media_register', { p_bucket: rule.bucket, p_path: path, p_bytes: body.byteLength, p_content_type: type });
  if (!record.ok) {
    await env.MEDIA.delete(key);
    return json({ error: record.status === 401 ? 'Please log in again.' : 'Upload failed. Please try again.' }, record.status === 401 ? 401 : 502, cors);
  }

  const result = { bucket: rule.bucket, path, bytes: body.byteLength, contentType: type };
  if (rule.bucket === 'avatars') result.url = `${new URL(request.url).origin}/f/avatars/${path}`;
  return json(result, 201, cors);
}

/** The first bytes must match the declared type (stops renamed files). */
function looksLike(type, b) {
  const text = (at, word) => [...word].every((char, i) => b[at + i] === char.charCodeAt(0));
  switch (type) {
    case 'image/jpeg':
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case 'image/png':
      return b[0] === 0x89 && text(1, 'PNG');
    case 'image/gif':
      return text(0, 'GIF8');
    case 'image/webp':
      return text(0, 'RIFF') && text(8, 'WEBP');
    case 'video/mp4':
      return text(4, 'ftyp');
    case 'video/webm':
      return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
    case 'audio/mpeg':
      return text(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
    default:
      return false;
  }
}

// ---------------------------------------------------------------- links

async function signLinks(request, env, cors) {
  const input = await readJson(request);
  const bucket = input?.bucket;
  const paths = Array.isArray(input?.paths) ? [...new Set(input.paths.filter((p) => typeof p === 'string' && SAFE_PATH.test(p)))] : [];
  if (!BUCKETS.has(bucket)) return json({ error: 'Unknown bucket.' }, 400, cors);
  if (paths.length > MAX_PATHS) return json({ error: `At most ${MAX_PATHS} files at a time.` }, 400, cors);
  const origin = new URL(request.url).origin;
  if (bucket === 'avatars') return json({ urls: Object.fromEntries(paths.map((p) => [p, `${origin}/f/avatars/${p}`])) }, 200, cors);
  if (!paths.length) return json({ urls: {} }, 200, cors);

  const token = bearer(request); // optional: visitors who aren't logged in can see public posts
  const allowed = await mediaAccess(env, token, 'read', bucket, paths);
  if (allowed.status) return json({ error: allowed.error }, allowed.status, cors);
  // Round the expiry up to the hour, so the same file gets the same link for a while (browser cache works).
  const expires = Math.ceil((Math.floor(Date.now() / 1000) + LINK_SECONDS[bucket]) / 3600) * 3600;
  const urls = {};
  for (const path of allowed.paths) urls[path] = `${origin}/f/${bucket}/${path}?e=${expires}&s=${await signature(env, bucket, path, expires)}`;
  return json({ urls, expires }, 200, cors);
}

let keyCache = { secret: '', key: null };
async function hmacKey(env) {
  if (keyCache.secret !== env.MEDIA_SIGNING_KEY) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.MEDIA_SIGNING_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    keyCache = { secret: env.MEDIA_SIGNING_KEY, key };
  }
  return keyCache.key;
}
const linkMessage = (bucket, path, expires) => new TextEncoder().encode(`${bucket}/${path}\n${expires}`);

async function signature(env, bucket, path, expires) {
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(env), linkMessage(bucket, path, expires));
  return base64url(new Uint8Array(mac));
}

async function validSignature(env, bucket, path, expires, given) {
  const bytes = fromBase64url(given);
  if (!bytes || bytes.length !== 32) return false;
  return crypto.subtle.verify('HMAC', await hmacKey(env), bytes, linkMessage(bucket, path, expires)); // constant-time compare
}

// ---------------------------------------------------------------- serve

async function serveFile(request, env, url) {
  const match = url.pathname.match(/^\/f\/(post-media|avatars|stories|chat-media)\/(.+)$/);
  let path = '';
  try {
    path = match ? decodeURIComponent(match[2]) : '';
  } catch {
    path = '';
  }
  if (!match || !SAFE_PATH.test(path) || /(^\/|\/\/|\.\.)/.test(path)) return plain('Not found', 404);
  const bucket = match[1];
  const now = Math.floor(Date.now() / 1000);
  let maxAge = 31536000;

  if (bucket !== 'avatars') {
    if (!env.MEDIA_SIGNING_KEY) return plain('Not set up', 503);
    const expires = Number(url.searchParams.get('e'));
    const given = url.searchParams.get('s') ?? '';
    if (!Number.isInteger(expires) || !given) return plain('This link is not valid.', 403);
    if (expires < now) return plain('This link has expired. Refresh the page.', 403);
    if (!(await validSignature(env, bucket, path, expires, given))) return plain('This link is not valid.', 403);
    maxAge = Math.min(expires - now, 6 * 3600);
  }

  let object;
  try {
    object = await env.MEDIA.get(`${bucket}/${path}`, { range: request.headers, onlyIf: request.headers });
  } catch {
    return plain('Range not satisfiable', 416);
  }
  if (!object) return plain('Not found', 404);

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', bucket === 'avatars' ? 'public, max-age=31536000, immutable' : `private, max-age=${maxAge}`);
  headers.set('x-content-type-options', 'nosniff');
  headers.set('content-security-policy', "default-src 'none'; sandbox");
  headers.set('cross-origin-resource-policy', 'cross-origin');
  headers.set('access-control-allow-origin', '*');
  headers.set('access-control-expose-headers', 'content-length, content-range, etag');

  if (!('body' in object)) return new Response(null, { status: 304, headers }); // "not modified"

  let status = 200;
  const range = object.range;
  if (request.headers.has('range') && range) {
    const offset = 'suffix' in range ? object.size - range.suffix : range.offset ?? 0;
    const length = 'suffix' in range ? range.suffix : range.length ?? object.size - offset;
    headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set('content-length', String(length));
    status = 206;
  } else {
    headers.set('content-length', String(object.size));
  }
  return new Response(request.method === 'HEAD' ? null : object.body, { status, headers });
}

// ---------------------------------------------------------------- delete

async function remove(request, env, cors) {
  const token = bearer(request);
  if (!userIdFromToken(token)) return json({ error: 'Please log in again.' }, 401, cors);
  const input = await readJson(request);
  const bucket = input?.bucket;
  const paths = Array.isArray(input?.paths) ? [...new Set(input.paths.filter((p) => typeof p === 'string' && SAFE_PATH.test(p)))] : [];
  if (!BUCKETS.has(bucket)) return json({ error: 'Unknown bucket.' }, 400, cors);
  if (paths.length > MAX_PATHS) return json({ error: `At most ${MAX_PATHS} files at a time.` }, 400, cors);
  if (!paths.length) return json({ deleted: [] }, 200, cors);

  const allowed = await mediaAccess(env, token, 'delete', bucket, paths);
  if (allowed.status) return json({ error: allowed.error }, allowed.status, cors);
  if (allowed.paths.length) {
    await env.MEDIA.delete(allowed.paths.map((p) => `${bucket}/${p}`));
    await rpc(env, token, 'media_unregister', { p_bucket: bucket, p_paths: allowed.paths });
  }
  return json({ deleted: allowed.paths, refused: paths.filter((p) => !allowed.paths.includes(p)) }, 200, cors);
}

// ---------------------------------------------------------------- admin usage (Cloudflare GraphQL Analytics)

// R2 operation classes (Cloudflare R2 pricing). Deletes are free.
const CLASS_A = new Set(['ListBuckets', 'PutBucket', 'ListObjects', 'PutObject', 'CopyObject', 'CompleteMultipartUpload', 'CreateMultipartUpload', 'LifecycleStorageTierTransition', 'ListMultipartUploads', 'UploadPart', 'UploadPartCopy', 'ListParts', 'PutBucketEncryption', 'PutBucketCors', 'PutBucketLifecycleConfiguration']);
const CLASS_B = new Set(['HeadBucket', 'HeadObject', 'GetObject', 'UsageSummary', 'GetBucketEncryption', 'GetBucketLocation', 'GetBucketCors', 'GetBucketLifecycleConfiguration']);
const FREE_OPS = new Set(['DeleteObject', 'DeleteBucket', 'AbortMultipartUpload']);
let usageCache = { at: 0, data: null };

async function adminUsage(request, env, cors) {
  const token = bearer(request);
  if (!userIdFromToken(token)) return json({ error: 'Please log in again.' }, 401, cors);
  const admin = await rpc(env, token, 'is_admin', {});
  if (admin.status === 401) return json({ error: 'Please log in again.' }, 401, cors);
  if (!admin.ok || admin.data !== true) return json({ error: 'Only admins can see usage.' }, 403, cors);
  if (!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) return json({ analytics: false }, 200, cors);

  const fresh = new URL(request.url).searchParams.get('fresh') === '1';
  if (!fresh && usageCache.data && Date.now() - usageCache.at < 5 * 60 * 1000) return json(usageCache.data, 200, cors);

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const twoDaysAgo = new Date(now.getTime() - 2 * 86400000);
  const iso = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const errors = [];

  const [storage, operations, workers] = await Promise.all([
    graphql(env, `query ($accountTag: string!, $start: Time!, $end: Time!) {
      viewer { accounts(filter: { accountTag: $accountTag }) {
        r2StorageAdaptiveGroups(limit: 1000, filter: { datetime_geq: $start, datetime_leq: $end }, orderBy: [datetime_DESC]) {
          max { objectCount payloadSize metadataSize }
          dimensions { datetime bucketName }
        }
      } }
    }`, { start: iso(twoDaysAgo), end: iso(now) }),
    graphql(env, `query ($accountTag: string!, $start: Time!, $end: Time!) {
      viewer { accounts(filter: { accountTag: $accountTag }) {
        r2OperationsAdaptiveGroups(limit: 10000, filter: { datetime_geq: $start, datetime_leq: $end }) {
          sum { requests }
          dimensions { actionType }
        }
      } }
    }`, { start: iso(monthStart), end: iso(now) }),
    graphql(env, `query ($accountTag: string!, $start: Time!, $end: Time!) {
      viewer { accounts(filter: { accountTag: $accountTag }) {
        workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: $start, datetime_leq: $end }) {
          sum { requests errors }
        }
      } }
    }`, { start: iso(dayStart), end: iso(now) }),
  ]);

  let storageResult = null;
  if (storage.ok) {
    const latest = new Map(); // newest reading per bucket (rows are newest first)
    for (const row of storage.account?.r2StorageAdaptiveGroups ?? []) {
      const bucket = row.dimensions?.bucketName ?? '';
      if (!latest.has(bucket)) latest.set(bucket, row);
    }
    const rows = [...latest.values()];
    storageResult = {
      bytes: rows.reduce((sum, row) => sum + Number(row.max?.payloadSize ?? 0) + Number(row.max?.metadataSize ?? 0), 0),
      objects: rows.reduce((sum, row) => sum + Number(row.max?.objectCount ?? 0), 0),
      measuredAt: rows.reduce((newest, row) => (row.dimensions?.datetime > newest ? row.dimensions.datetime : newest), ''),
      buckets: rows.map((row) => ({ bucket: row.dimensions?.bucketName ?? '', bytes: Number(row.max?.payloadSize ?? 0) + Number(row.max?.metadataSize ?? 0), objects: Number(row.max?.objectCount ?? 0) })),
    };
  } else errors.push(`storage: ${storage.error}`);

  let operationsResult = null;
  if (operations.ok) {
    const totals = { classA: 0, classB: 0, free: 0, other: 0 };
    const byAction = {};
    for (const row of operations.account?.r2OperationsAdaptiveGroups ?? []) {
      const action = row.dimensions?.actionType ?? 'Unknown';
      const count = Number(row.sum?.requests ?? 0);
      byAction[action] = (byAction[action] ?? 0) + count;
      if (CLASS_A.has(action)) totals.classA += count;
      else if (CLASS_B.has(action)) totals.classB += count;
      else if (FREE_OPS.has(action)) totals.free += count;
      else totals.other += count;
    }
    operationsResult = { ...totals, byAction };
  } else errors.push(`operations: ${operations.error}`);

  let workersResult = null;
  if (workers.ok) {
    const rows = workers.account?.workersInvocationsAdaptive ?? [];
    workersResult = { requestsToday: rows.reduce((sum, row) => sum + Number(row.sum?.requests ?? 0), 0), errorsToday: rows.reduce((sum, row) => sum + Number(row.sum?.errors ?? 0), 0) };
  } else errors.push(`workers: ${workers.error}`);

  const data = { analytics: true, measuredAt: now.toISOString(), monthStart: monthStart.toISOString(), dayStart: dayStart.toISOString(), storage: storageResult, operations: operationsResult, workers: workersResult, errors };
  if (!errors.length) usageCache = { at: Date.now(), data };
  return json(data, 200, cors);
}

async function graphql(env, query, variables) {
  try {
    const response = await fetch(env.CF_GRAPHQL_URL || 'https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.CF_ANALYTICS_TOKEN.trim()}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables: { accountTag: env.CF_ACCOUNT_ID.trim(), ...variables } }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, error: response.status === 401 || response.status === 403 ? 'the analytics token was refused' : `Cloudflare answered ${response.status}` };
    if (body?.errors?.length) return { ok: false, error: String(body.errors[0]?.message ?? 'query failed').slice(0, 160) };
    return { ok: true, account: body?.data?.viewer?.accounts?.[0] ?? null };
  } catch {
    return { ok: false, error: 'Cloudflare could not be reached' };
  }
}

// ---------------------------------------------------------------- Supabase

async function rpc(env, token, name, args) {
  const headers = { apikey: env.SUPABASE_ANON_KEY.trim(), 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const response = await fetch(`${env.SUPABASE_URL.trim().replace(/\/+$/, '')}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
    const data = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

async function mediaAccess(env, token, action, bucket, paths) {
  const result = await rpc(env, token, 'media_access', { p_action: action, p_bucket: bucket, p_paths: paths });
  if (result.ok) return { paths: Array.isArray(result.data) ? result.data : [] };
  if (result.status === 401 || result.status === 403) return { status: 401, error: 'Please log in again.' };
  if (result.status === 404) return { status: 503, error: 'Media storage is not set up yet (run supabase/upgrade-r2-media.sql).' };
  return { status: 502, error: 'Couldn’t check permission. Please try again.' };
}

// ---------------------------------------------------------------- helpers

function corsHeaders(request, env) {
  const origin = request.headers.get('origin');
  if (!origin) return null;
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return null;
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, HEAD, POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, x-media-kind, x-chat-conversation',
    vary: 'Origin',
  };
}

function bearer(request) {
  const value = request.headers.get('authorization') ?? '';
  return value.toLowerCase().startsWith('bearer ') ? value.slice(7).trim() : '';
}

/** Reads the user id from the login token. Supabase verifies the token itself on every permission check. */
function userIdFromToken(token) {
  try {
    const [, payload] = token.split('.');
    const claims = JSON.parse(new TextDecoder().decode(fromBase64url(payload)));
    if (claims.role !== 'authenticated' || !UUID.test(claims.sub ?? '')) return null;
    if (typeof claims.exp === 'number' && claims.exp < Date.now() / 1000) return null;
    return claims.sub.toLowerCase();
  } catch {
    return null;
  }
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function json(body, status, extra) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
}
const plain = (text, status) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' } });

function base64url(bytes) {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64url(value) {
  try {
    const text = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4));
    return Uint8Array.from(text, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

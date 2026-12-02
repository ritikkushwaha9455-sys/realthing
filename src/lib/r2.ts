import { supabase } from './supabase';

// Cloudflare R2 media, through the Realfeed media Worker (cloudflare/media-worker).
// Files saved in R2 have names starting with "r2-" (e.g. <user id>/r2-<uuid>.jpg), so old Supabase
// files and new R2 files can live side by side with no database change.

const RAW_URL = (import.meta.env.VITE_MEDIA_WORKER_URL ?? '').trim().replace(/\/+$/, '');
/** The Worker's address, or '' when R2 isn't set up. */
export const MEDIA_WORKER_URL = /^https?:\/\/[^\s/]+$/.test(RAW_URL) ? RAW_URL : '';
/** New uploads go to R2 (otherwise Supabase Storage, as before). */
export const R2_UPLOADS = Boolean(MEDIA_WORKER_URL) && (import.meta.env.VITE_MEDIA_UPLOADS ?? '').trim().toLowerCase() === 'r2';

export type MediaBucket = 'post-media' | 'avatars' | 'stories' | 'chat-media';
export type R2Kind = 'post' | 'avatar' | 'story' | 'chat';

/** True for files stored in R2. */
export const isR2Path = (path: string) => /(^|\/)r2-[^/]+$/.test(path);

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');
export const r2PublicUrl = (bucket: MediaBucket, path: string) => `${MEDIA_WORKER_URL}/f/${bucket}/${encodePath(path)}`;

async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

class MediaError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** One request to the Worker; a network hiccup or a busy server is retried once. */
async function call<T>(route: string, init: RequestInit, needsLogin: boolean): Promise<T> {
  if (!MEDIA_WORKER_URL) throw new MediaError('Media storage isn’t set up.', 0);
  const token = await accessToken();
  if (needsLogin && !token) throw new MediaError('Please log in again.', 401);
  const headers = new Headers(init.headers);
  if (token) headers.set('authorization', `Bearer ${token}`);
  for (let attempt = 0; ; attempt += 1) {
    let response: Response;
    try {
      response = await fetch(`${MEDIA_WORKER_URL}${route}`, { ...init, headers });
    } catch {
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 800));
        continue;
      }
      throw new MediaError('Upload failed — check your internet connection and try again.', 0);
    }
    if ([502, 503, 504].includes(response.status) && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 800));
      continue;
    }
    const body = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!response.ok) throw new MediaError(body?.error || 'Something went wrong. Please try again.', response.status);
    return body as T;
  }
}

/** Saves a file in R2 and returns its path (to store in the database). */
export async function r2Upload(kind: R2Kind, file: Blob, contentType: string, options: { conversationId?: string } = {}): Promise<string> {
  const headers: Record<string, string> = { 'content-type': contentType, 'x-media-kind': kind };
  if (options.conversationId) headers['x-chat-conversation'] = options.conversationId;
  const result = await call<{ path: string }>('/upload', { method: 'POST', headers, body: file }, true);
  return result.path;
}

/** Links for R2 files the viewer may see (files they may not see get no link). */
export async function r2Sign(bucket: MediaBucket, paths: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const unique = [...new Set(paths)];
  if (!unique.length || !MEDIA_WORKER_URL) return result;
  if (bucket === 'avatars') {
    for (const path of unique) result.set(path, r2PublicUrl(bucket, path));
    return result;
  }
  for (let i = 0; i < unique.length; i += 100) {
    const { urls } = await call<{ urls: Record<string, string> }>(
      '/sign',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bucket, paths: unique.slice(i, i + 100) }) },
      false,
    );
    for (const [path, url] of Object.entries(urls ?? {})) result.set(path, url);
  }
  return result;
}

/** Removes R2 files the person may delete; returns the ones removed. */
export async function r2Remove(bucket: MediaBucket, paths: string[]): Promise<string[]> {
  const unique = [...new Set(paths)];
  if (!unique.length || !MEDIA_WORKER_URL) return [];
  const removed: string[] = [];
  for (let i = 0; i < unique.length; i += 100) {
    const { deleted } = await call<{ deleted: string[] }>(
      '/delete',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bucket, paths: unique.slice(i, i + 100) }) },
      true,
    );
    removed.push(...(deleted ?? []));
  }
  return removed;
}

export interface R2Health {
  reachable: boolean;
  bucketConnected: boolean;
  secretsSet: boolean;
  analyticsSet: boolean;
}

/** Is the Worker online and fully set up? (No login needed; it never returns secrets.) */
export async function r2Health(): Promise<R2Health> {
  if (!MEDIA_WORKER_URL) return { reachable: false, bucketConnected: false, secretsSet: false, analyticsSet: false };
  try {
    const response = await fetch(`${MEDIA_WORKER_URL}/`, { cache: 'no-store' });
    const body = (await response.json()) as Partial<R2Health> & { ok?: boolean };
    return { reachable: Boolean(body.ok), bucketConnected: Boolean(body.bucketConnected), secretsSet: Boolean(body.secretsSet), analyticsSet: Boolean(body.analyticsSet) };
  } catch {
    return { reachable: false, bucketConnected: false, secretsSet: false, analyticsSet: false };
  }
}

export interface CloudflareUsage {
  analytics: boolean;
  measuredAt?: string;
  monthStart?: string;
  storage?: { bytes: number; objects: number; measuredAt: string; buckets: { bucket: string; bytes: number; objects: number }[] } | null;
  operations?: { classA: number; classB: number; free: number; other: number; byAction: Record<string, number> } | null;
  workers?: { requestsToday: number; errorsToday: number } | null;
  errors?: string[];
}

/** Cloudflare's own numbers for R2 and Workers (admins only; needs the analytics token on the Worker). */
export function r2AdminUsage(fresh = false): Promise<CloudflareUsage> {
  return call<CloudflareUsage>(`/admin/usage${fresh ? '?fresh=1' : ''}`, { method: 'POST' }, true);
}

import { uuid } from './uuid';
import { AVATAR_BUCKET, MEDIA_BUCKET, supabase } from './supabase';

export type UploadKind = 'image' | 'video' | 'audio' | 'avatar' | 'chat';

interface UploadRule {
  /** MIME type → file extension stored in the database. */
  types: Record<string, string>;
  maxBytes: number;
  hint: string;
}

const MB = 1024 * 1024;
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

/** Must match the bucket limits and posts_shape check in supabase/schema.sql. */
export const UPLOAD_RULES: Record<UploadKind, UploadRule> = {
  image: { types: IMAGE_TYPES, maxBytes: 5 * MB, hint: 'JPG, PNG, WebP or GIF, up to 5 MB.' },
  video: { types: { 'video/mp4': 'mp4', 'video/webm': 'webm' }, maxBytes: 50 * MB, hint: 'MP4 or WebM, up to 50 MB.' },
  audio: { types: { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3' }, maxBytes: 20 * MB, hint: 'MP3, up to 20 MB.' },
  avatar: { types: IMAGE_TYPES, maxBytes: 2 * MB, hint: 'JPG, PNG, WebP or GIF, up to 2 MB.' },
  chat: { types: IMAGE_TYPES, maxBytes: 5 * MB, hint: 'JPG, PNG, WebP or GIF, up to 5 MB.' },
};

export const acceptFor = (kind: UploadKind) =>
  kind === 'audio' ? 'audio/mpeg,.mp3' : Object.keys(UPLOAD_RULES[kind].types).join(',');

/** Returns what's wrong with the file, or null when it's fine. */
export function fileProblem(kind: UploadKind, file: File | null | undefined): string | null {
  const rule = UPLOAD_RULES[kind];
  if (!file) return null;
  const isMp3ByName = kind === 'audio' && /\.mp3$/i.test(file.name);
  if (!rule.types[file.type] && !isMp3ByName) return `That file type isn’t supported. ${rule.hint}`;
  if (file.size > rule.maxBytes) return `That file is too large. ${rule.hint}`;
  return null;
}

/** Uploads into the person's own folder and returns the storage path. */
export async function uploadFile(kind: UploadKind, userId: string, file: File): Promise<string> {
  const problem = fileProblem(kind, file);
  if (problem) throw new Error(problem);

  const rule = UPLOAD_RULES[kind];
  const extension = kind === 'audio' ? 'mp3' : rule.types[file.type];
  const contentType = kind === 'audio' ? 'audio/mpeg' : file.type;
  const bucket = kind === 'avatar' ? AVATAR_BUCKET : MEDIA_BUCKET;
  const path = `${userId}/${uuid()}.${extension}`;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType, cacheControl: '31536000', upsert: false });
  if (error) throw error;
  return path;
}

export async function removeFiles(paths: (string | null | undefined)[]) {
  const real = paths.filter((path): path is string => Boolean(path));
  if (real.length === 0) return;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).remove(real);
  if (error) console.error('Could not remove files', error);
}

export const avatarPublicUrl = (path: string) => supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;

const SIGNED_URL_SECONDS = 60 * 60 * 6;

/** One request for every private file on screen. Files the viewer may not see simply get no link. */
export async function signMediaPaths(paths: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths)];
  const result = new Map<string, string>();
  if (unique.length === 0) return result;

  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(unique, SIGNED_URL_SECONDS);
  if (error) {
    console.error('Could not sign media links', error);
    return result;
  }
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) result.set(item.path, item.signedUrl);
  }
  return result;
}

/** Reels limits (change here). */
export const REEL_LIMITS = { maxSeconds: 180, minSide: 200, maxSide: 4096 };

export interface VideoCheck {
  problem: string | null;
  poster: Blob | null;
  width: number;
  height: number;
  duration: number;
}

/** Reads a video's length and size in the browser and grabs a poster frame (JPEG, longest side ≤ 720px). */
export async function inspectVideo(file: File): Promise<VideoCheck> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;
  const fail = (problem: string): VideoCheck => ({ problem, poster: null, width: 0, height: 0, duration: 0 });
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('timeout')), 15000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('unreadable'));
      };
    });
    const { duration, videoWidth: width, videoHeight: height } = video;
    if (!width || !height) return fail('This video can’t be read. Try an MP4 or WebM file.');
    if (Number.isFinite(duration) && duration > REEL_LIMITS.maxSeconds) return fail(`Videos can be up to ${REEL_LIMITS.maxSeconds / 60} minutes long.`);
    if (Math.min(width, height) < REEL_LIMITS.minSide) return fail('That video is too small. Use one at least 200 pixels wide.');
    if (Math.max(width, height) > REEL_LIMITS.maxSide) return fail('That video is larger than 4K. Export a smaller version and try again.');

    let poster: Blob | null = null;
    try {
      video.currentTime = Math.min(1, (Number.isFinite(duration) ? duration : 2) / 2);
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 3000);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
      });
      const scale = Math.min(1, 720 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
      poster = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    } catch {
      poster = null; // a poster is nice to have, never required
    }
    return { problem: null, poster, width, height, duration };
  } catch {
    return fail('This video can’t be read. Try an MP4 or WebM file.');
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

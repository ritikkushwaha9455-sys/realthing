import { R2_UPLOADS, r2Upload } from '../lib/r2';
import { removePaths, signPaths } from '../lib/storage';
import { supabase } from '../lib/supabase';
import { uuid } from '../lib/uuid';

const BUCKET = 'stories' as const;
export const STORY_PHOTO_MS = 5000;
export const STORY_MAX_VIDEO_SECONDS = 60;
export const REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '👏'] as const;

export type StoryKind = 'photo' | 'video' | 'text';
export type ElementType = 'text' | 'emoji' | 'sticker' | 'mention' | 'poll' | 'question' | 'countdown' | 'link' | 'hashtag';
export type FontKey = 'sans' | 'serif' | 'mono' | 'rounded' | 'bold';

/** One thing on the canvas. x/y are the centre as 0–1 fractions of the 9:16 canvas; size is % of its width. */
export interface StoryElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  text?: string;
  color?: string;
  font?: FontKey;
  size?: number;
  align?: 'left' | 'center' | 'right';
  boxed?: boolean;
  emoji?: string;
  sticker?: string;
  handle?: string;
  question?: string;
  options?: [string, string];
  title?: string;
  endsAt?: string;
  url?: string;
  label?: string;
  tag?: string;
}

export interface StoryLayout {
  fit?: 'fill' | 'fit';
  zoom?: number;
  offsetX?: number;
  offsetY?: number;
  trimStart?: number;
  trimEnd?: number;
  muted?: boolean;
  /** Front-camera video: show it flipped like the preview. */
  mirror?: boolean;
}

export interface Story {
  id: string;
  authorId: string;
  kind: StoryKind;
  mediaPath: string | null;
  mediaUrl: string | null;
  background: string;
  layout: StoryLayout;
  elements: StoryElement[];
  createdAt: string;
  expiresAt: string;
  seen: boolean;
}

export interface StoryRing {
  authorId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  storyCount: number;
  latestAt: string;
  hasUnseen: boolean;
}

interface StoryRow {
  id: string;
  author_id: string;
  kind: StoryKind;
  media_path: string | null;
  background: string;
  layout: StoryLayout;
  elements: StoryElement[];
  created_at: string;
  expires_at: string;
}

export async function fetchStoryRings(): Promise<StoryRing[]> {
  const { data, error } = await supabase.rpc('list_story_rings');
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    authorId: row.author_id as string,
    handle: row.handle as string,
    displayName: row.display_name as string,
    avatarUrl: (row.avatar_url as string | null) ?? null,
    isVerified: Boolean(row.is_verified),
    storyCount: Number(row.story_count),
    latestAt: row.latest_at as string,
    hasUnseen: Boolean(row.has_unseen),
  }));
}

/** Active stories of one person, oldest first, with signed media links and whether you've seen each. */
export async function fetchStories(authorId: string, viewerId: string | null): Promise<Story[]> {
  const { data, error } = await supabase.from('stories').select('*').eq('author_id', authorId).gt('expires_at', new Date().toISOString()).order('created_at');
  if (error) throw error;
  return hydrate((data ?? []) as StoryRow[], viewerId);
}

export async function fetchStory(storyId: string, viewerId: string | null): Promise<Story | null> {
  const { data, error } = await supabase.from('stories').select('*').eq('id', storyId).maybeSingle();
  if (error) throw error;
  return data ? (await hydrate([data as StoryRow], viewerId))[0] : null;
}

async function hydrate(rows: StoryRow[], viewerId: string | null): Promise<Story[]> {
  const urls = await signPaths(BUCKET, rows.map((row) => row.media_path), 60 * 60);
  let seen = new Set<string>();
  if (viewerId && rows.length) {
    const { data } = await supabase.from('story_views').select('story_id').eq('viewer_id', viewerId).in('story_id', rows.map((row) => row.id));
    seen = new Set(((data ?? []) as { story_id: string }[]).map((row) => row.story_id));
  }
  return rows.map((row) => ({
    id: row.id,
    authorId: row.author_id,
    kind: row.kind,
    mediaPath: row.media_path,
    mediaUrl: row.media_path ? urls.get(row.media_path) ?? null : null,
    background: row.background,
    layout: row.layout ?? {},
    elements: Array.isArray(row.elements) ? row.elements : [],
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    seen: viewerId === row.author_id || seen.has(row.id),
  }));
}

/** Photos are re-encoded in the browser (longest side ≤ 1920 px, JPEG) to keep stories light. */
export async function compressImage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (context) {
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  bitmap.close?.();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not prepare the photo.'))), 'image/jpeg', 0.9));
}

/** Upload camera JPEGs as they are when already story-sized (no second compression); shrink everything else once. */
export async function preparePhoto(file: File): Promise<Blob> {
  if (file.type === 'image/jpeg' && file.size <= 4 * 1024 * 1024) {
    try {
      const bitmap = await createImageBitmap(file);
      const longest = Math.max(bitmap.width, bitmap.height);
      bitmap.close?.();
      if (longest <= 1920) return file;
    } catch {
      /* fall through to compressing */
    }
  }
  return compressImage(file);
}

export interface NewStory {
  userId: string;
  kind: StoryKind;
  file: Blob | null;
  fileType?: string;
  background: string;
  layout: StoryLayout;
  elements: StoryElement[];
}

/** Uploads a story's photo or video (nothing for text stories) and returns its path in the stories bucket. */
export async function uploadStoryFile(input: NewStory, onStep?: (step: 'uploading' | 'saving') => void): Promise<string | null> {
  if (input.kind === 'text') return null;
  if (!input.file) throw new Error('Add a photo or video first.');
  onStep?.('uploading');
  const contentType = input.kind === 'photo' ? 'image/jpeg' : input.fileType || 'video/mp4';
  if (R2_UPLOADS) return r2Upload('story', input.file, contentType);
  const ext = input.kind === 'photo' ? 'jpg' : input.fileType?.startsWith('video/webm') ? 'webm' : 'mp4';
  const mediaPath = `${input.userId}/${uuid()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(mediaPath, input.file, { contentType, upsert: false });
  if (error) throw error;
  return mediaPath;
}

export async function removeStoryFile(path: string | null) {
  if (path) await removePaths(BUCKET, [path]);
}

export async function publishStory(input: NewStory, onStep?: (step: 'uploading' | 'saving') => void): Promise<Story> {
  const mediaPath = await uploadStoryFile(input, onStep);
  onStep?.('saving');
  const { data, error } = await supabase
    .from('stories')
    .insert({ author_id: input.userId, kind: input.kind, media_path: mediaPath, background: input.background, layout: input.layout, elements: input.elements })
    .select('*')
    .single();
  if (error) {
    if (mediaPath) await removePaths(BUCKET, [mediaPath]); // don't leave the file behind
    throw error;
  }
  return (await hydrate([data as StoryRow], input.userId))[0];
}

export async function deleteStory(story: Story) {
  const { error } = await supabase.from('stories').delete().eq('id', story.id);
  if (error) throw error;
  if (story.mediaPath) void removePaths(BUCKET, [story.mediaPath]);
}

export async function recordView(storyId: string) {
  const { error } = await supabase.rpc('record_story_view', { p_story: storyId });
  if (error) throw error;
}

export async function reactToStory(storyId: string, emoji: string) {
  const { error } = await supabase.rpc('react_to_story', { p_story: storyId, p_emoji: emoji });
  if (error) throw error;
}

export type PollResults = Record<string, { counts: [number, number]; mine: 0 | 1 | null }>;

export async function fetchPollResults(storyId: string): Promise<PollResults> {
  const { data, error } = await supabase.rpc('story_poll_results', { p_story: storyId });
  if (error) throw error;
  return (data ?? {}) as PollResults;
}

export async function votePoll(storyId: string, stickerId: string, choice: 0 | 1): Promise<PollResults> {
  const { data, error } = await supabase.rpc('vote_story_poll', { p_story: storyId, p_sticker: stickerId, p_choice: choice });
  if (error) throw error;
  return (data ?? {}) as PollResults;
}

export async function answerQuestion(storyId: string, stickerId: string, body: string) {
  const { error } = await supabase.rpc('answer_story_question', { p_story: storyId, p_sticker: stickerId, p_body: body });
  if (error) throw error;
}

export interface StoryInsights {
  viewers: { handle: string; display_name: string; avatar_url: string | null; is_verified: boolean; viewed_at: string; reaction: string | null }[];
  answers: { handle: string; is_verified: boolean; body: string; created_at: string }[];
}

export async function fetchInsights(storyId: string): Promise<StoryInsights> {
  const { data, error } = await supabase.rpc('story_insights', { p_story: storyId });
  if (error) throw error;
  const raw = (data ?? {}) as Partial<StoryInsights>;
  return { viewers: raw.viewers ?? [], answers: raw.answers ?? [] };
}

// Scheduled posts, reels and stories (like Instagram's "Schedule this post").
// Files are uploaded when you schedule; the database shares the post by itself at the chosen time
// (supabase/upgrade-scheduled-posts.sql), and checks everything up front so it can't fail later.
import { removeFiles, signMediaPaths, uploadFile } from '../lib/media';
import { signPaths } from '../lib/storage';
import { supabase } from '../lib/supabase';
import type { PostType } from '../types/models';
import type { NewPost } from './posts';
import { removeStoryFile, uploadStoryFile, type NewStory, type StoryKind } from './stories';

export const SCHEDULE_MIN_MINUTES = 10;
export const SCHEDULE_MAX_DAYS = 75;
const SETUP_FILE = 'supabase/upgrade-scheduled-posts.sql';
/** Fired on window when something is scheduled, shared or deleted, so counters can refresh. */
export const SCHEDULED_CHANGED = 'realfeed:scheduled-changed';

export function announceScheduledChange() {
  window.dispatchEvent(new Event(SCHEDULED_CHANGED));
}

/** Clear text for a database that hasn't been upgraded yet; other errors pass through. */
function check(error: unknown): never {
  const e = (error ?? {}) as { code?: string; message?: string };
  if (e.code === 'PGRST202' || e.code === 'PGRST205' || e.code === '42P01' || /scheduled_posts|could not find the (function|table)/i.test(e.message ?? '')) {
    throw new Error(`Scheduling isn’t switched on yet. Run ${SETUP_FILE} in the Supabase SQL Editor.`);
  }
  throw error;
}

/** Why a time can't be used, or null when it's fine. */
export function scheduleProblem(at: Date | null): string | null {
  if (!at || Number.isNaN(at.getTime())) return 'Pick a date and time.';
  if (at.getTime() < Date.now() + SCHEDULE_MIN_MINUTES * 60_000) return `Pick a time at least ${SCHEDULE_MIN_MINUTES} minutes from now.`;
  if (at.getTime() > Date.now() + SCHEDULE_MAX_DAYS * 86_400_000) return `You can schedule up to ${SCHEDULE_MAX_DAYS} days ahead.`;
  return null;
}

/** The next full hour that is at least 30 minutes away: a sensible default. */
export function defaultScheduleTime(): Date {
  const at = new Date(Date.now() + 30 * 60_000);
  at.setMinutes(0, 0, 0);
  at.setHours(at.getHours() + 1);
  return at;
}

/** "Today at 7:30 pm", "Tomorrow at 9:00 am", "Sat, 27 Dec at 6:15 pm". */
export function formatScheduleTime(at: Date | string): string {
  const date = typeof at === 'string' ? new Date(at) : at;
  const time = date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return `${dayLabel(date)} at ${time}`;
}

/** The same, for the middle of a sentence: "today at 7:30 pm". */
export function formatScheduleTimeInline(at: Date | string): string {
  return formatScheduleTime(at).replace(/^Today/, 'today').replace(/^Tomorrow/, 'tomorrow');
}

export function dayLabel(date: Date): string {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((start(date) - start(new Date())) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

export interface ScheduledItem {
  id: string;
  kind: 'post' | 'story';
  postType: PostType | null;
  storyKind: StoryKind | null;
  body: string;
  mediaPath: string | null;
  audioPath: string | null;
  posterPath: string | null;
  songTitle: string | null;
  pollOptions: string[] | null;
  storyBackground: string | null;
  publishAt: string;
  status: 'scheduled' | 'failed';
  error: string | null;
  createdAt: string;
  /** Signed link to a still picture for the list (photo, reel cover, song cover or photo story). */
  thumbUrl: string | null;
  /** Reels without a cover and video stories: the video itself, to show its first frame. */
  videoUrl: string | null;
}

interface ScheduledRow {
  id: string;
  kind: 'post' | 'story';
  post_type: PostType | null;
  story_kind: StoryKind | null;
  body: string;
  media_path: string | null;
  audio_path: string | null;
  poster_path: string | null;
  song_title: string | null;
  poll_options: string[] | null;
  story_background: string | null;
  publish_at: string;
  status: 'scheduled' | 'failed';
  error: string | null;
  created_at: string;
}

const COLUMNS = 'id, kind, post_type, story_kind, body, media_path, audio_path, poster_path, song_title, poll_options, story_background, publish_at, status, error, created_at';

/** Uploads the files now and saves the post to be shared at `publishAt`. */
export async function schedulePost(input: NewPost, publishAt: Date): Promise<void> {
  const problem = scheduleProblem(publishAt);
  if (problem) throw new Error(problem);
  const { userId, type } = input;
  const uploaded: string[] = [];
  try {
    let mediaPath: string | null = null;
    let audioPath: string | null = null;
    let posterPath: string | null = null;
    if (type === 'photo' && input.file) mediaPath = await uploadFile('image', userId, input.file);
    if (type === 'reel' && input.file) mediaPath = await uploadFile('video', userId, input.file);
    if (type === 'song') {
      if (input.file) audioPath = await uploadFile('audio', userId, input.file);
      if (input.cover) mediaPath = await uploadFile('image', userId, input.cover);
    }
    if (mediaPath) uploaded.push(mediaPath);
    if (audioPath) uploaded.push(audioPath);
    if (type === 'reel' && input.poster) {
      try {
        posterPath = await uploadFile('image', userId, new File([input.poster], 'poster.jpg', { type: 'image/jpeg' }));
        uploaded.push(posterPath);
      } catch {
        posterPath = null; // the cover frame is optional
      }
    }
    const { error } = await supabase.from('scheduled_posts').insert({
      author_id: userId,
      kind: 'post',
      post_type: type,
      body: input.body,
      media_path: mediaPath,
      audio_path: audioPath,
      poster_path: posterPath,
      song_title: type === 'song' ? input.songTitle?.trim() || null : null,
      song_artist: type === 'song' ? input.songArtist?.trim() || null : null,
      poll_options: type === 'poll' ? input.options ?? [] : null,
      publish_at: publishAt.toISOString(),
    });
    if (error) check(error);
    announceScheduledChange();
  } catch (error) {
    await removeFiles(uploaded).catch(() => undefined); // don't leave files behind
    throw error;
  }
}

/** Uploads the story's photo or video now and saves it to be shared at `publishAt`. */
export async function scheduleStory(input: NewStory, publishAt: Date, onStep?: (step: 'uploading' | 'saving') => void): Promise<void> {
  const problem = scheduleProblem(publishAt);
  if (problem) throw new Error(problem);
  const mediaPath = await uploadStoryFile(input, onStep);
  onStep?.('saving');
  const { error } = await supabase.from('scheduled_posts').insert({
    author_id: input.userId,
    kind: 'story',
    story_kind: input.kind,
    media_path: mediaPath,
    story_background: input.background,
    story_layout: input.layout,
    story_elements: input.elements,
    publish_at: publishAt.toISOString(),
  });
  if (error) {
    await removeStoryFile(mediaPath).catch(() => undefined);
    check(error);
  }
  announceScheduledChange();
}

export async function fetchScheduled(): Promise<ScheduledItem[]> {
  const { data, error } = await supabase.from('scheduled_posts').select(COLUMNS).order('publish_at', { ascending: true });
  if (error) check(error);
  const rows = (data ?? []) as ScheduledRow[];

  const still = (row: ScheduledRow) =>
    row.kind === 'story' ? (row.story_kind === 'photo' ? row.media_path : null)
      : row.post_type === 'photo' || row.post_type === 'song' ? row.media_path
        : row.post_type === 'reel' ? row.poster_path : null;
  const video = (row: ScheduledRow) =>
    (row.kind === 'story' && row.story_kind === 'video') || (row.post_type === 'reel' && !row.poster_path) ? row.media_path : null;

  const postPaths = rows.filter((row) => row.kind === 'post').flatMap((row) => [still(row), video(row)]).filter((p): p is string => Boolean(p));
  const storyPaths = rows.filter((row) => row.kind === 'story').flatMap((row) => [still(row), video(row)]).filter((p): p is string => Boolean(p));
  const [postUrls, storyUrls] = await Promise.all([
    postPaths.length ? signMediaPaths(postPaths).catch(() => new Map<string, string>()) : new Map<string, string>(),
    storyPaths.length ? signPaths('stories', storyPaths, 3600).catch(() => new Map<string, string>()) : new Map<string, string>(),
  ]);
  const link = (row: ScheduledRow, path: string | null) => (path ? (row.kind === 'story' ? storyUrls : postUrls).get(path) ?? null : null);

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    postType: row.post_type,
    storyKind: row.story_kind,
    body: row.body,
    mediaPath: row.media_path,
    audioPath: row.audio_path,
    posterPath: row.poster_path,
    songTitle: row.song_title,
    pollOptions: row.poll_options,
    storyBackground: row.story_background,
    publishAt: row.publish_at,
    status: row.status,
    error: row.error,
    createdAt: row.created_at,
    thumbUrl: link(row, still(row)),
    videoUrl: link(row, video(row)),
  }));
}

/** How many of your things are waiting to be shared (0 when scheduling isn't set up). */
export async function countScheduled(): Promise<number> {
  const { count, error } = await supabase.from('scheduled_posts').select('id', { count: 'exact', head: true });
  if (error) return 0;
  return count ?? 0;
}

export async function shareScheduledNow(id: string): Promise<void> {
  const { error } = await supabase.rpc('share_scheduled_now', { p_id: id });
  if (error) check(error);
  announceScheduledChange();
}

export async function rescheduleScheduled(id: string, at: Date): Promise<void> {
  const problem = scheduleProblem(at);
  if (problem) throw new Error(problem);
  const { error } = await supabase.rpc('reschedule_scheduled', { p_id: id, p_at: at.toISOString() });
  if (error) check(error);
  announceScheduledChange();
}

/** Deletes it from the schedule and removes its uploaded files (it was never shared). */
export async function deleteScheduled(item: ScheduledItem): Promise<void> {
  const { error } = await supabase.from('scheduled_posts').delete().eq('id', item.id);
  if (error) check(error);
  if (item.kind === 'story') await removeStoryFile(item.mediaPath).catch(() => undefined);
  else await removeFiles([item.mediaPath, item.audioPath, item.posterPath]).catch(() => undefined);
  announceScheduledChange();
}

/** Shares anything that is due. The database also does this every minute; this is the fallback. */
export async function publishDueScheduled(): Promise<number> {
  const { data, error } = await supabase.rpc('publish_due_scheduled');
  if (error) return 0;
  return Number(data ?? 0);
}

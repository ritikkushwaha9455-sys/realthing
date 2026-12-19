import { MEDIA_WORKER_URL, r2Remove } from '../lib/r2';
import { removePaths } from '../lib/storage';
import { supabase } from '../lib/supabase';

export interface DayCount {
  day: string; // YYYY-MM-DD in the viewer's time zone
  count: number;
}

export interface AdminStats {
  timezone: string;
  usersTotal: number;
  usersToday: number;
  users7d: number;
  active7d: number;
  loginsToday: number;
  googleUsers: number;
  emailUsers: number;
  unconfirmed: number;
  paused: number;
  postsTotal: number;
  postsToday: number;
  postsByType: Record<string, number>;
  commentsTotal: number;
  likesTotal: number;
  reportsOpen: number;
  signupsByDay: DayCount[];
  postsByDay: DayCount[];
  storageBytes: number | null;
  savesTotal: number;
  votesTotal: number;
  followsTotal: number;
  requestsPending: number;
  topPosts: { id: string; type: string; body: string; handle: string; display_name: string; likes: number; replies: number }[];
  activeMembers: { handle: string; display_name: string; avatar_url: string | null; posts: number }[];
}

export interface NamedCount {
  name: string;
  count: number;
}

export interface AdminTraffic {
  visitorsToday: number;
  visitors7d: number;
  visitsToday: number;
  visits7d: number;
  signedIn7d: number;
  trackingSince: string | null;
  visitorsByDay: DayCount[];
  topPages: NamedCount[];
  sources: NamedCount[];
  devices: Record<string, number>;
}

export interface AdminUser {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  email: string;
  providers: string[];
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  isPrivate: boolean;
  deactivated: boolean;
  isAdmin: boolean;
  postCount: number;
  isVerified: boolean;
  followers: number;
  following: number;
}

const viewerTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const num = (value: unknown) => Number(value ?? 0);

export async function fetchAdminStats(): Promise<AdminStats> {
  const { data, error } = await supabase.rpc('admin_stats', { p_tz: viewerTimeZone() });
  if (error) throw error;
  const raw = (data ?? {}) as Record<string, unknown>;
  const days = (value: unknown) =>
    ((value as { day: string; count: number }[] | null) ?? []).map((item) => ({ day: item.day, count: num(item.count) }));
  return {
    timezone: String(raw.timezone ?? 'UTC'),
    usersTotal: num(raw.users_total),
    usersToday: num(raw.users_today),
    users7d: num(raw.users_7d),
    active7d: num(raw.active_7d),
    loginsToday: num(raw.logins_today),
    googleUsers: num(raw.google_users),
    emailUsers: num(raw.email_users),
    unconfirmed: num(raw.unconfirmed),
    paused: num(raw.paused),
    postsTotal: num(raw.posts_total),
    postsToday: num(raw.posts_today),
    postsByType: (raw.posts_by_type as Record<string, number>) ?? {},
    commentsTotal: num(raw.comments_total),
    likesTotal: num(raw.likes_total),
    reportsOpen: num(raw.reports_open),
    signupsByDay: days(raw.signups_by_day),
    postsByDay: days(raw.posts_by_day),
    storageBytes: raw.storage_bytes === null || raw.storage_bytes === undefined ? null : num(raw.storage_bytes),
    savesTotal: num(raw.saves_total),
    votesTotal: num(raw.votes_total),
    followsTotal: num(raw.follows_total),
    requestsPending: num(raw.requests_pending),
    topPosts: (raw.top_posts as AdminStats['topPosts']) ?? [],
    activeMembers: (raw.active_members as AdminStats['activeMembers']) ?? [],
  };
}

export async function fetchAdminTraffic(): Promise<AdminTraffic> {
  const { data, error } = await supabase.rpc('admin_traffic', { p_tz: viewerTimeZone() });
  if (error) throw error;
  const raw = (data ?? {}) as Record<string, unknown>;
  const list = (value: unknown) =>
    ((value as { name: string; count: number }[] | null) ?? []).map((item) => ({ name: item.name, count: num(item.count) }));
  return {
    visitorsToday: num(raw.visitors_today),
    visitors7d: num(raw.visitors_7d),
    visitsToday: num(raw.visits_today),
    visits7d: num(raw.visits_7d),
    signedIn7d: num(raw.signed_in_7d),
    trackingSince: (raw.tracking_since as string | null) ?? null,
    visitorsByDay: ((raw.visitors_by_day as DayCount[] | null) ?? []).map((item) => ({ day: item.day, count: num(item.count) })),
    topPages: list(raw.top_pages),
    sources: list(raw.sources),
    devices: (raw.devices as Record<string, number>) ?? {},
  };
}

interface AdminUserRow {
  id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  email: string | null;
  providers: string[] | null;
  created_at: string;
  last_sign_in_at: string | null;
  email_confirmed: boolean;
  is_private: boolean;
  deactivated: boolean;
  is_admin: boolean;
  post_count: number;
  is_verified?: boolean;
  followers?: number;
  following?: number;
  total_count?: number;
}

export const ADMIN_PAGE_SIZE = 30;
export type UserFilter = 'all' | 'verified' | 'unverified' | 'admins' | 'private' | 'paused' | 'unconfirmed' | 'google' | 'email';
export type UserOrder = 'last_login' | 'newest' | 'oldest' | 'posts' | 'followers' | 'handle';

const toAdminUser = (row: AdminUserRow): AdminUser => ({
  id: row.id,
  handle: row.handle,
  displayName: row.display_name,
  avatarUrl: row.avatar_url,
  email: row.email ?? '',
  providers: row.providers ?? [],
  createdAt: row.created_at,
  lastSignInAt: row.last_sign_in_at,
  emailConfirmed: row.email_confirmed,
  isPrivate: row.is_private,
  deactivated: row.deactivated,
  isAdmin: row.is_admin,
  postCount: num(row.post_count),
  isVerified: Boolean(row.is_verified),
  followers: num(row.followers),
  following: num(row.following),
});

export async function fetchAdminUsers({
  search = '',
  order = 'last_login',
  limit = ADMIN_PAGE_SIZE,
  offset = 0,
  filter = 'all',
}: { search?: string; order?: UserOrder; limit?: number; offset?: number; filter?: UserFilter } = {}): Promise<{ users: AdminUser[]; total: number }> {
  const { data, error } = await supabase.rpc('admin_users', {
    p_search: search || null,
    p_order: order,
    p_limit: limit,
    p_offset: offset,
    p_filter: filter,
  });
  if (error) throw error;
  const rows = (data ?? []) as AdminUserRow[];
  return { users: rows.map(toAdminUser), total: rows.length ? num(rows[0].total_count) : 0 };
}

/** "1 Dec 2026, 4:57 pm" in the viewer's own time zone. */
export const exactTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// ---------------------------------------------------------------------------
// Date ranges
// ---------------------------------------------------------------------------
export type RangeKey = 'today' | '7d' | '30d' | '90d' | 'custom';
export interface DateRange {
  key: RangeKey;
  from: string; // YYYY-MM-DD, viewer's time zone
  to: string;
}
export const RANGE_LABELS: Record<RangeKey, string> = { today: 'Today', '7d': '7 days', '30d': '30 days', '90d': '90 days', custom: 'Custom' };

/** YYYY-MM-DD for a date in the viewer's own time zone. */
export function localDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: viewerTimeZone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function rangeFor(key: RangeKey, from?: string | null, to?: string | null): DateRange {
  const today = localDay();
  const valid = (value?: string | null) => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
  if (key === 'custom' && valid(from) && valid(to)) {
    let start = from as string;
    let end = (to as string) > today ? today : (to as string);
    if (start > end) [start, end] = [end, start];
    if (addDays(start, 365) < end) start = addDays(end, -365);
    return { key, from: start, to: end };
  }
  const span = key === 'today' ? 0 : key === '30d' ? 29 : key === '90d' ? 89 : 6;
  return { key: key === 'custom' ? '7d' : key, from: addDays(today, -span), to: today };
}

export const formatDay = (day: string, withYear = false) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });

// ---------------------------------------------------------------------------
// Analytics for a date range (admin_analytics)
// ---------------------------------------------------------------------------
export interface AnalyticsDay {
  day: string;
  newUsers: number;
  active: number;
  wau: number;
  mau: number;
  posts: number;
  reels: number;
  comments: number;
  likes: number;
  messages: number | null;
  stories: number | null;
  storageBytes: number | null;
}

export interface RecentEvent {
  kind: 'signup' | 'post' | 'report' | 'verification';
  at: string;
  handle: string;
  isVerified: boolean;
  detail: string | null;
  postId: string | null;
}

export interface AdminAnalytics {
  timezone: string;
  from: string;
  to: string;
  trackingSince: string | null;
  totals: {
    users: number;
    signupsToday: number;
    posts: number;
    reels: number;
    comments: number;
    likes: number;
    saves: number;
    follows: number;
    followRequests: number;
    reports: number;
    reportsOpen: number;
    paused: number;
    messages: number | null;
    messagesWithPhotos: number | null;
    conversations: number | null;
    messagesInRange: number | null;
    chattersInRange: number | null;
    stories: number | null;
    storiesActive: number | null;
    storiesInRange: number | null;
    verificationPending: number | null;
  };
  active: { today: number; d7: number; d30: number };
  range: { newUsers: number; posts: number; reels: number; comments: number; likes: number; active: number };
  days: AnalyticsDay[];
  topPosts: { id: string; type: string; body: string; handle: string; display_name: string; is_verified: boolean; likes: number; replies: number; created_at: string }[];
  recent: RecentEvent[];
}

const maybe = (value: unknown) => (value === null || value === undefined ? null : Number(value));

export async function fetchAnalytics(range: DateRange): Promise<AdminAnalytics> {
  const { data, error } = await supabase.rpc('admin_analytics', { p_from: range.from, p_to: range.to, p_tz: viewerTimeZone() });
  if (error) throw error;
  const raw = (data ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const t = raw.totals ?? {};
  const byDay = (list: { day: string; count?: number; bytes?: number }[] | null, key: 'count' | 'bytes') =>
    new Map((list ?? []).map((item) => [item.day, num(item[key])]));
  const msgs = raw.messages_by_day ? byDay(raw.messages_by_day, 'count') : null;
  const stories = raw.stories_by_day ? byDay(raw.stories_by_day, 'count') : null;
  const storage = raw.storage_by_day ? byDay(raw.storage_by_day, 'bytes') : null;
  return {
    timezone: String(raw.timezone ?? 'UTC'),
    from: String(raw.from ?? range.from),
    to: String(raw.to ?? range.to),
    trackingSince: raw.tracking_since ?? null,
    totals: {
      users: num(t.users),
      signupsToday: num(t.signups_today),
      posts: num(t.posts),
      reels: num(t.reels),
      comments: num(t.comments),
      likes: num(t.likes),
      saves: num(t.saves),
      follows: num(t.follows),
      followRequests: num(t.follow_requests),
      reports: num(t.reports),
      reportsOpen: num(t.reports_open),
      paused: num(t.paused),
      messages: maybe(t.messages),
      messagesWithPhotos: maybe(t.messages_with_photos),
      conversations: maybe(t.conversations),
      messagesInRange: maybe(t.messages_range),
      chattersInRange: maybe(t.chatters_range),
      stories: maybe(t.stories),
      storiesActive: maybe(t.stories_active),
      storiesInRange: maybe(t.stories_range),
      verificationPending: maybe(t.verification_pending),
    },
    active: { today: num(raw.active?.today), d7: num(raw.active?.d7), d30: num(raw.active?.d30) },
    range: {
      newUsers: num(raw.range?.new_users),
      posts: num(raw.range?.posts),
      reels: num(raw.range?.reels),
      comments: num(raw.range?.comments),
      likes: num(raw.range?.likes),
      active: num(raw.range?.active),
    },
    days: ((raw.series ?? []) as Record<string, unknown>[]).map((item) => {
      const day = String(item.day);
      return {
        day,
        newUsers: num(item.new_users),
        active: num(item.active),
        wau: num(item.wau),
        mau: num(item.mau),
        posts: num(item.posts),
        reels: num(item.reels),
        comments: num(item.comments),
        likes: num(item.likes),
        messages: msgs ? msgs.get(day) ?? 0 : null,
        stories: stories ? stories.get(day) ?? 0 : null,
        storageBytes: storage ? storage.get(day) ?? 0 : null,
      };
    }),
    topPosts: raw.top_posts ?? [],
    recent: ((raw.recent ?? []) as Record<string, unknown>[]).map((item) => ({
      kind: item.kind as RecentEvent['kind'],
      at: String(item.at),
      handle: String(item.handle ?? ''),
      isVerified: Boolean(item.is_verified),
      detail: (item.detail as string | null) ?? null,
      postId: (item.post_id as string | null) ?? null,
    })),
  };
}

// ---------------------------------------------------------------------------
// Data usage (admin_usage)
// ---------------------------------------------------------------------------
export interface AdminUsage {
  measuredAt: string;
  database: { bytes: number; records: number; tables: { name: string; bytes: number; rows: number }[] };
  storage: {
    totalBytes: number;
    totalFiles: number;
    buckets: { bucket: string; files: number; bytes: number; bytes7d: number }[];
    kinds: { kind: string; files: number; bytes: number }[];
    uploadsByDay: { day: string; bytes: number }[];
    topUsers: { handle: string; display_name: string; avatar_url: string | null; is_verified: boolean; files: number; bytes: number }[];
  } | null;
  storiesCleanup: { expiredRows: number; expiredFiles: number; expiredBytes: number; orphanFiles: number; orphanBytes: number } | null;
  users: { total: number; signedIn30d: number };
  history: { day: string; dbBytes: number; storageBytes: number | null; files: number | null; records: number | null }[];
}

export async function fetchUsage(): Promise<AdminUsage> {
  const { data, error } = await supabase.rpc('admin_usage', { p_tz: viewerTimeZone() });
  if (error) throw error;
  const raw = (data ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const st = raw.storage;
  const sc = raw.stories_cleanup;
  return {
    measuredAt: String(raw.measured_at ?? new Date().toISOString()),
    database: {
      bytes: num(raw.database?.bytes),
      records: num(raw.database?.records),
      tables: ((raw.database?.tables ?? []) as Record<string, unknown>[]).map((t) => ({ name: String(t.name), bytes: num(t.bytes), rows: num(t.rows) })),
    },
    storage: st
      ? {
          totalBytes: num(st.total_bytes),
          totalFiles: num(st.total_files),
          buckets: ((st.buckets ?? []) as Record<string, unknown>[]).map((b) => ({ bucket: String(b.bucket), files: num(b.files), bytes: num(b.bytes), bytes7d: num(b.bytes_7d) })),
          kinds: ((st.kinds ?? []) as Record<string, unknown>[]).map((k) => ({ kind: String(k.kind), files: num(k.files), bytes: num(k.bytes) })),
          uploadsByDay: ((st.uploads_by_day ?? []) as Record<string, unknown>[]).map((d) => ({ day: String(d.day), bytes: num(d.bytes) })),
          topUsers: st.top_users ?? [],
        }
      : null,
    storiesCleanup: sc
      ? { expiredRows: num(sc.expired_rows), expiredFiles: num(sc.expired_files), expiredBytes: num(sc.expired_bytes), orphanFiles: num(sc.orphan_files), orphanBytes: num(sc.orphan_bytes) }
      : null,
    users: { total: num(raw.users?.total), signedIn30d: num(raw.users?.signed_in_30d) },
    history: ((raw.history ?? []) as Record<string, unknown>[]).map((h) => ({
      day: String(h.day),
      dbBytes: num(h.db_bytes),
      storageBytes: maybe(h.storage_bytes),
      files: maybe(h.files),
      records: maybe(h.records),
    })),
  };
}

export interface R2Usage {
  totalBytes: number;
  totalFiles: number;
  uploadsThisMonth: number;
  bytesThisMonth: number;
  buckets: { bucket: string; bytes: number; files: number }[];
}

/** What Realfeed has stored in Cloudflare R2 (recorded at upload time). null = R2 SQL not installed. */
export async function fetchR2Usage(): Promise<R2Usage | null> {
  const { data, error } = await supabase.rpc('admin_r2_usage');
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return null;
    throw error;
  }
  const raw = (data ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  return {
    totalBytes: num(raw.total_bytes),
    totalFiles: num(raw.total_files),
    uploadsThisMonth: num(raw.uploads_this_month),
    bytesThisMonth: num(raw.bytes_this_month),
    buckets: (Array.isArray(raw.buckets) ? raw.buckets : []).map((b: Record<string, unknown>) => ({ bucket: String(b.bucket), bytes: num(b.bytes), files: num(b.files) })),
  };
}

/** Removes expired / leftover story files (through the Storage API), then the expired story rows. */
export async function cleanUpExpiredStories(onProgress?: (removedFiles: number) => void): Promise<{ files: number; bytes: number; rows: number }> {
  let files = 0;
  let bytes = 0;
  for (let round = 0; round < 20; round += 1) {
    const { data, error } = await supabase.rpc('admin_story_cleanup_list', { p_limit: 100 });
    if (error) throw error;
    const list = (data ?? []) as { path: string; bytes: number }[];
    if (!list.length) break;
    const { data: removed, error: removeError } = await supabase.storage.from('stories').remove(list.map((item) => item.path));
    if (removeError) throw removeError;
    const gone = new Set((removed ?? []).map((item) => item.name));
    if (!gone.size) break; // nothing could be removed: stop instead of looping
    files += gone.size;
    bytes += list.filter((item) => gone.has(item.path)).reduce((sum, item) => sum + num(item.bytes), 0);
    onProgress?.(files);
  }
  // Story files stored in Cloudflare R2.
  if (MEDIA_WORKER_URL) {
    for (let round = 0; round < 20; round += 1) {
      const { data, error } = await supabase.rpc('admin_r2_story_cleanup_list', { p_limit: 100 });
      if (error) {
        if (error.code === 'PGRST202' || error.code === '42883') break; // R2 SQL not installed yet
        throw error;
      }
      const list = (data ?? []) as { path: string; bytes: number }[];
      if (!list.length) break;
      const gone = new Set(await r2Remove('stories', list.map((item) => item.path)));
      if (!gone.size) break;
      files += gone.size;
      bytes += list.filter((item) => gone.has(item.path)).reduce((sum, item) => sum + num(item.bytes), 0);
      onProgress?.(files);
    }
  }
  const { data: rows, error } = await supabase.rpc('admin_delete_expired_stories');
  if (error) throw error;
  return { files, bytes, rows: num(rows) };
}

// ---------------------------------------------------------------------------
// Stories, admins, content moderation
// ---------------------------------------------------------------------------
export interface AdminStory {
  id: string;
  kind: 'photo' | 'video' | 'text';
  media_path: string | null;
  created_at: string;
  expires_at: string;
  active: boolean;
  stickers: number;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  views: number;
  reactions: number;
}

export async function fetchAdminStories(limit = 30, offset = 0): Promise<AdminStory[]> {
  const { data, error } = await supabase.rpc('admin_story_list', { p_limit: limit, p_offset: offset });
  if (error) throw error;
  return (data ?? []) as AdminStory[];
}

export async function deleteStoryAsAdmin(story: Pick<AdminStory, 'id' | 'media_path'>) {
  const { error } = await supabase.from('stories').delete().eq('id', story.id);
  if (error) throw error;
  if (story.media_path) await removePaths('stories', [story.media_path]);
}

export interface AdminAccount {
  handle: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  email: string;
  added_at: string;
}

export async function fetchAdmins(): Promise<AdminAccount[]> {
  const { data, error } = await supabase.rpc('admin_list_admins');
  if (error) throw error;
  return (data ?? []) as AdminAccount[];
}

export type ContentKind = 'posts' | 'reels' | 'comments';
export interface ContentItem {
  id: string;
  kind: ContentKind;
  type: string;
  body: string;
  createdAt: string;
  likes: number;
  replies: number;
  postId: string;
  paths: (string | null)[];
  author: { id?: string; handle: string; displayName: string; avatarUrl: string | null; isVerified: boolean };
}

interface AuthorRow {
  id?: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  is_verified?: boolean;
}

export async function fetchContent({
  kind,
  range,
  search,
  order,
  limit = ADMIN_PAGE_SIZE,
  offset = 0,
}: {
  kind: ContentKind;
  range: DateRange;
  search: string;
  order: 'newest' | 'popular';
  limit?: number;
  offset?: number;
}): Promise<{ items: ContentItem[]; total: number }> {
  const start = new Date(`${range.from}T00:00:00`).toISOString();
  const end = new Date(new Date(`${range.to}T00:00:00`).getTime() + 86400000).toISOString();
  const term = search.trim().replace(/[%_,()]/g, ' ').trim();
  if (kind === 'comments') {
    let query = supabase
      .from('comments')
      .select('id, body, created_at, post_id, author:profiles!comments_author_id_fkey ( id, handle, display_name, avatar_url, is_verified )', { count: 'exact' })
      .gte('created_at', start)
      .lt('created_at', end);
    if (term) query = query.ilike('body', `%${term}%`);
    const { data, error, count } = await query.order('created_at', { ascending: false }).range(offset, offset + limit - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as { id: string; body: string; created_at: string; post_id: string; author: AuthorRow | null }[];
    return {
      total: count ?? rows.length,
      items: rows.map((row) => ({
        id: row.id,
        kind,
        type: 'reply',
        body: row.body,
        createdAt: row.created_at,
        likes: 0,
        replies: 0,
        postId: row.post_id,
        paths: [],
        author: toAuthor(row.author),
      })),
    };
  }
  let query = supabase
    .from('posts')
    .select('id, type, body, created_at, like_count, comment_count, media_path, audio_path, poster_path, author:profiles!posts_author_id_fkey ( id, handle, display_name, avatar_url, is_verified )', { count: 'exact' })
    .gte('created_at', start)
    .lt('created_at', end);
  query = kind === 'reels' ? query.eq('type', 'reel') : query.neq('type', 'reel');
  if (term) query = query.ilike('body', `%${term}%`);
  query = order === 'popular' ? query.order('like_count', { ascending: false }).order('created_at', { ascending: false }) : query.order('created_at', { ascending: false });
  const { data, error, count } = await query.range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data ?? []) as unknown as {
    id: string; type: string; body: string; created_at: string; like_count: number; comment_count: number;
    media_path: string | null; audio_path: string | null; poster_path: string | null; author: AuthorRow | null;
  }[];
  return {
    total: count ?? rows.length,
    items: rows.map((row) => ({
      id: row.id,
      kind,
      type: row.type,
      body: row.body,
      createdAt: row.created_at,
      likes: num(row.like_count),
      replies: num(row.comment_count),
      postId: row.id,
      paths: [row.media_path, row.audio_path, row.poster_path],
      author: toAuthor(row.author),
    })),
  };
}

function toAuthor(row: AuthorRow | null) {
  return { id: row?.id, handle: row?.handle ?? 'unknown', displayName: row?.display_name ?? 'Unknown', avatarUrl: row?.avatar_url ?? null, isVerified: Boolean(row?.is_verified) };
}

export async function deleteContent(item: ContentItem) {
  if (item.kind === 'comments') {
    const { error } = await supabase.from('comments').delete().eq('id', item.id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('posts').delete().eq('id', item.id);
  if (error) throw error;
  const paths = item.paths.filter((path): path is string => Boolean(path));
  if (paths.length) await removePaths('post-media', paths);
}

// ---------------------------------------------------------------------------
// Errors: say what is wrong and how to fix it.
// ---------------------------------------------------------------------------
export const SETUP_FILE = 'supabase/upgrade-admin-usage-follows.sql';

export function adminErrorText(error: unknown): string {
  const e = (error ?? {}) as { code?: string; message?: string; name?: string };
  const message = e.message ?? String(error ?? '');
  if (e.code === 'PGRST202' || /could not find the function/i.test(message)) {
    return `The database is missing the dashboard functions. Run ${SETUP_FILE} in the Supabase SQL Editor, then press Refresh.`;
  }
  if (e.code === '42501' || /only admins/i.test(message)) return 'This account is not an admin.';
  if (e.code === '42P01' || /does not exist/i.test(message)) return `A table is missing (${message}). Run the upgrade SQL files in order, then press Refresh.`;
  if (e.name === 'TypeError' || /failed to fetch|network/i.test(message)) return 'No connection to the server. Check your internet and press Refresh.';
  return message || 'Something went wrong. Press Refresh to try again.';
}

export function formatBytes(bytes: number | null | undefined) {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? Math.round(value) : value < 10 ? value.toFixed(2) : value < 100 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/** Project id from the Supabase URL (https://<project>.supabase.co), for links to Supabase's own dashboard. */
export function supabaseProjectRef(): string | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const match = url?.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co/i);
  return match ? match[1] : null;
}

// ---------------------------------------------------------------------------
// Delete anything: accounts, follows and notifications (supabase/upgrade-admin-delete.sql).
// ---------------------------------------------------------------------------
export const DELETE_SETUP_FILE = 'supabase/upgrade-admin-delete.sql';

function deleteSetupError(error: unknown): never {
  const e = (error ?? {}) as { code?: string; message?: string };
  if (e.code === 'PGRST202' || /could not find the function/i.test(e.message ?? '')) {
    throw new Error(`Run ${DELETE_SETUP_FILE} in the Supabase SQL Editor first, then try again.`);
  }
  throw error;
}

/** Deletes the person's post files first (best effort), then the account and everything linked to it. */
export async function deleteAccountAsAdmin(userId: string) {
  const { data: files } = await supabase.from('posts').select('media_path, audio_path, poster_path').eq('author_id', userId).limit(1000);
  const { error } = await supabase.rpc('admin_delete_account', { p_user: userId });
  if (error) deleteSetupError(error);
  const paths = ((files ?? []) as { media_path: string | null; audio_path: string | null; poster_path: string | null }[]).flatMap((row) => [
    row.media_path,
    row.audio_path,
    row.poster_path,
  ]);
  if (paths.some(Boolean)) await removePaths('post-media', paths).catch(() => undefined);
}

export interface AdminPerson {
  id?: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
}

export interface AdminFollow {
  follower: AdminPerson & { id: string };
  following: AdminPerson & { id: string };
  status: 'pending' | 'accepted';
  createdAt: string;
}

export async function fetchAdminFollows({ search, limit = ADMIN_PAGE_SIZE, offset = 0 }: { search: string; limit?: number; offset?: number }) {
  const { data, error } = await supabase.rpc('admin_follows', { p_search: search || null, p_limit: limit, p_offset: offset });
  if (error) deleteSetupError(error);
  const rows = (data ?? []) as {
    follower_id: string; follower_handle: string; follower_name: string; follower_avatar: string | null; follower_verified: boolean;
    following_id: string; following_handle: string; following_name: string; following_avatar: string | null; following_verified: boolean;
    status: 'pending' | 'accepted'; created_at: string; total_count: number;
  }[];
  return {
    total: num(rows[0]?.total_count),
    follows: rows.map(
      (row): AdminFollow => ({
        follower: { id: row.follower_id, handle: row.follower_handle, displayName: row.follower_name, avatarUrl: row.follower_avatar, isVerified: row.follower_verified },
        following: { id: row.following_id, handle: row.following_handle, displayName: row.following_name, avatarUrl: row.following_avatar, isVerified: row.following_verified },
        status: row.status,
        createdAt: row.created_at,
      }),
    ),
  };
}

export async function deleteFollowAsAdmin(follow: AdminFollow) {
  const { error } = await supabase.rpc('admin_delete_follow', { p_follower: follow.follower.id, p_following: follow.following.id });
  if (error) deleteSetupError(error);
}

export interface AdminNotification {
  id: string;
  kind: string;
  excerpt: string | null;
  postId: string | null;
  isRead: boolean;
  createdAt: string;
  recipient: AdminPerson;
  actor: AdminPerson;
}

export async function fetchAdminNotifications({ search, limit = ADMIN_PAGE_SIZE, offset = 0 }: { search: string; limit?: number; offset?: number }) {
  const { data, error } = await supabase.rpc('admin_notifications', { p_search: search || null, p_limit: limit, p_offset: offset });
  if (error) deleteSetupError(error);
  const rows = (data ?? []) as {
    id: string; kind: string; excerpt: string | null; post_id: string | null; is_read: boolean; created_at: string;
    recipient_handle: string; recipient_name: string; recipient_avatar: string | null; recipient_verified: boolean;
    actor_handle: string; actor_name: string; actor_avatar: string | null; actor_verified: boolean; total_count: number;
  }[];
  return {
    total: num(rows[0]?.total_count),
    notifications: rows.map(
      (row): AdminNotification => ({
        id: row.id,
        kind: row.kind,
        excerpt: row.excerpt,
        postId: row.post_id,
        isRead: row.is_read,
        createdAt: row.created_at,
        recipient: { handle: row.recipient_handle, displayName: row.recipient_name, avatarUrl: row.recipient_avatar, isVerified: row.recipient_verified },
        actor: { handle: row.actor_handle, displayName: row.actor_name, avatarUrl: row.actor_avatar, isVerified: row.actor_verified },
      }),
    ),
  };
}

export async function deleteNotificationAsAdmin(id: string) {
  const { error } = await supabase.rpc('admin_delete_notification', { p_id: id });
  if (error) deleteSetupError(error);
}

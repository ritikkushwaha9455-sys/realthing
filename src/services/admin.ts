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
}

export const ADMIN_PAGE_SIZE = 30;

export async function fetchAdminUsers({
  search = '',
  order = 'last_login',
  limit = ADMIN_PAGE_SIZE,
  offset = 0,
}: { search?: string; order?: 'last_login' | 'newest'; limit?: number; offset?: number } = {}): Promise<AdminUser[]> {
  const { data, error } = await supabase.rpc('admin_users', {
    p_search: search || null,
    p_order: order,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  return ((data ?? []) as AdminUserRow[]).map((row) => ({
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
  }));
}

/** "1 Dec 2026, 4:57 pm" in the viewer's own time zone. */
export const exactTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// One person, managed from the admin dashboard (/admin/users/:userId).
// Everything here goes through admin-only database functions in supabase/upgrade-admin-manage.sql,
// which check is_admin() themselves, so nobody else can call them even straight through the API.
import { removePaths } from '../lib/storage';
import { supabase } from '../lib/supabase';

export const MANAGE_SETUP_FILE = 'supabase/upgrade-admin-manage.sql';

const num = (value: unknown) => Number(value ?? 0);

/** Friendly text for a missing setup file; other errors pass through unchanged. */
function check(error: unknown): never {
  const e = (error ?? {}) as { code?: string; message?: string };
  if (e.code === 'PGRST202' || /could not find the function/i.test(e.message ?? '')) {
    throw new Error(`Run ${MANAGE_SETUP_FILE} in the Supabase SQL Editor first, then press Refresh.`);
  }
  throw error;
}

export interface AdminUserCounts {
  photos: number;
  reels: number;
  thoughts: number;
  songs: number;
  polls: number;
  stories: number;
  comments: number;
  likesGiven: number;
  likesReceived: number;
  followers: number;
  following: number;
  requests: number;
  messagesSent: number;
}

export interface AdminUserDetail {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  location: string;
  avatarUrl: string | null;
  isPrivate: boolean;
  pausedAt: string | null;
  isVerified: boolean;
  verifiedCategory: string | null;
  verifiedAt: string | null;
  email: string;
  phone: string | null;
  providers: string[];
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmedAt: string | null;
  blockedUntil: string | null;
  isAdmin: boolean;
  counts: AdminUserCounts;
}

interface DetailRow {
  id: string;
  handle: string;
  display_name: string;
  bio: string | null;
  location: string | null;
  avatar_url: string | null;
  is_private: boolean;
  deactivated_at: string | null;
  is_verified: boolean;
  verified_category: string | null;
  verified_at: string | null;
  email: string | null;
  phone: string | null;
  providers: string[] | null;
  created_at: string;
  last_sign_in_at: string | null;
  email_confirmed_at: string | null;
  banned_until: string | null;
  is_admin: boolean;
  counts: Record<string, unknown> | null;
}

export async function fetchAdminUserDetail(userId: string): Promise<AdminUserDetail> {
  const { data, error } = await supabase.rpc('admin_user_detail', { p_user: userId });
  if (error) check(error);
  const row = data as DetailRow;
  const c = row.counts ?? {};
  return {
    id: row.id,
    handle: row.handle,
    displayName: row.display_name,
    bio: row.bio ?? '',
    location: row.location ?? '',
    avatarUrl: row.avatar_url,
    isPrivate: row.is_private,
    pausedAt: row.deactivated_at,
    isVerified: Boolean(row.is_verified),
    verifiedCategory: row.verified_category,
    verifiedAt: row.verified_at,
    email: row.email ?? '',
    phone: row.phone || null,
    providers: row.providers ?? [],
    createdAt: row.created_at,
    lastSignInAt: row.last_sign_in_at,
    emailConfirmedAt: row.email_confirmed_at,
    // Supabase keeps a past date after a block ends; only a future date means "blocked now".
    blockedUntil: row.banned_until && new Date(row.banned_until).getTime() > Date.now() ? row.banned_until : null,
    isAdmin: Boolean(row.is_admin),
    counts: {
      photos: num(c.photos),
      reels: num(c.reels),
      thoughts: num(c.thoughts),
      songs: num(c.songs),
      polls: num(c.polls),
      stories: num(c.stories),
      comments: num(c.comments),
      likesGiven: num(c.likes_given),
      likesReceived: num(c.likes_received),
      followers: num(c.followers),
      following: num(c.following),
      requests: num(c.requests),
      messagesSent: num(c.messages_sent),
    },
  };
}

export type UserPostKind = 'all' | 'reel' | 'photo' | 'thought' | 'song' | 'poll';

export interface AdminUserPost {
  id: string;
  type: 'thought' | 'photo' | 'reel' | 'song' | 'poll';
  body: string;
  mediaPath: string | null;
  audioPath: string | null;
  posterPath: string | null;
  songTitle: string | null;
  likes: number;
  comments: number;
  createdAt: string;
}

export async function fetchAdminUserPosts(userId: string, kind: UserPostKind, limit: number, offset: number) {
  const { data, error } = await supabase.rpc('admin_user_posts', { p_user: userId, p_kind: kind, p_limit: limit, p_offset: offset });
  if (error) check(error);
  const rows = (data ?? []) as {
    id: string; type: AdminUserPost['type']; body: string; media_path: string | null; audio_path: string | null;
    poster_path: string | null; song_title: string | null; like_count: number; comment_count: number; created_at: string; total_count: number;
  }[];
  return {
    total: rows.length ? num(rows[0].total_count) : 0,
    items: rows.map<AdminUserPost>((row) => ({
      id: row.id,
      type: row.type,
      body: row.body,
      mediaPath: row.media_path,
      audioPath: row.audio_path,
      posterPath: row.poster_path,
      songTitle: row.song_title,
      likes: num(row.like_count),
      comments: num(row.comment_count),
      createdAt: row.created_at,
    })),
  };
}

export interface AdminUserComment {
  id: string;
  body: string;
  createdAt: string;
  postId: string;
  postType: string;
  postBody: string;
  postAuthorHandle: string;
}

export async function fetchAdminUserComments(userId: string, limit: number, offset: number) {
  const { data, error } = await supabase.rpc('admin_user_comments', { p_user: userId, p_limit: limit, p_offset: offset });
  if (error) check(error);
  const rows = (data ?? []) as {
    id: string; body: string; created_at: string; post_id: string; post_type: string; post_body: string | null; post_author_handle: string; total_count: number;
  }[];
  return {
    total: rows.length ? num(rows[0].total_count) : 0,
    items: rows.map<AdminUserComment>((row) => ({
      id: row.id,
      body: row.body,
      createdAt: row.created_at,
      postId: row.post_id,
      postType: row.post_type,
      postBody: row.post_body ?? '',
      postAuthorHandle: row.post_author_handle,
    })),
  };
}

export interface AdminUserStory {
  id: string;
  kind: 'photo' | 'video' | 'text';
  mediaPath: string | null;
  background: string;
  createdAt: string;
  expiresAt: string;
}

export async function fetchAdminUserStories(userId: string, limit: number, offset: number) {
  const { data, error } = await supabase.rpc('admin_user_stories', { p_user: userId, p_limit: limit, p_offset: offset });
  if (error) check(error);
  const rows = (data ?? []) as {
    id: string; kind: AdminUserStory['kind']; media_path: string | null; background: string; created_at: string; expires_at: string; total_count: number;
  }[];
  return {
    total: rows.length ? num(rows[0].total_count) : 0,
    items: rows.map<AdminUserStory>((row) => ({
      id: row.id,
      kind: row.kind,
      mediaPath: row.media_path,
      background: row.background,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    })),
  };
}

export interface ProfileEdit {
  displayName: string;
  handle: string;
  bio: string;
  location: string;
  isPrivate: boolean;
  removeAvatar: boolean;
}

export async function updateProfileAsAdmin(userId: string, edit: ProfileEdit) {
  const { error } = await supabase.rpc('admin_update_profile', {
    p_user: userId,
    p_display_name: edit.displayName,
    p_handle: edit.handle,
    p_bio: edit.bio,
    p_location: edit.location,
    p_is_private: edit.isPrivate,
    p_remove_avatar: edit.removeAvatar,
  });
  if (error) check(error);
}

export async function updatePostAsAdmin(postId: string, body: string) {
  const { error } = await supabase.rpc('admin_update_post', { p_post: postId, p_body: body });
  if (error) check(error);
}

export async function updateCommentAsAdmin(commentId: string, body: string) {
  const { error } = await supabase.rpc('admin_update_comment', { p_comment: commentId, p_body: body });
  if (error) check(error);
}

export async function setLoginBlocked(userId: string, blocked: boolean) {
  const { error } = await supabase.rpc('admin_set_login_blocked', { p_user: userId, p_blocked: blocked });
  if (error) check(error);
}

/** Deletes a post or reel (the database removes its likes and comments), then its files. */
export async function deletePostAsAdmin(post: Pick<AdminUserPost, 'id' | 'mediaPath' | 'audioPath' | 'posterPath'>) {
  const { error } = await supabase.from('posts').delete().eq('id', post.id);
  if (error) throw error;
  const paths = [post.mediaPath, post.audioPath, post.posterPath].filter((path): path is string => Boolean(path));
  if (paths.length) await removePaths('post-media', paths).catch(() => undefined);
}

export async function deleteCommentAsAdmin(commentId: string) {
  const { error } = await supabase.from('comments').delete().eq('id', commentId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Permanent history: deleted accounts, posts, reels, comments and live stories,
// plus admin edits and login blocks. Written by the database itself (triggers),
// so it can't be skipped, and nobody can delete it from the app.
// ---------------------------------------------------------------------------
export type HistoryAction = 'deleted' | 'edited' | 'blocked' | 'unblocked';
export type HistoryActionFilter = 'all' | 'deleted' | 'edited' | 'blocked';
export type HistoryTypeFilter = 'all' | 'account' | 'post' | 'reel' | 'comment' | 'story';
export type HistoryDoneBy = 'admin' | 'owner' | 'other' | 'system' | 'with_account' | 'with_post';

export interface HistoryEntry {
  id: number;
  action: HistoryAction;
  itemType: 'account' | 'post' | 'comment' | 'story';
  itemId: string | null;
  ownerId: string | null;
  ownerHandle: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerExists: boolean;
  summary: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  doneBy: string | null;
  doneByHandle: string | null;
  doneByKind: HistoryDoneBy;
  itemCreatedAt: string | null;
  createdAt: string;
}

export async function fetchHistory({
  search = '',
  action = 'all',
  type = 'all',
  owner = null,
  limit = 30,
  offset = 0,
}: { search?: string; action?: HistoryActionFilter; type?: HistoryTypeFilter; owner?: string | null; limit?: number; offset?: number }) {
  const { data, error } = await supabase.rpc('admin_history_list', {
    p_search: search || null,
    p_action: action,
    p_type: type,
    p_owner: owner,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) check(error);
  const rows = (data ?? []) as {
    id: number; action: HistoryAction; item_type: HistoryEntry['itemType']; item_id: string | null; owner_id: string | null;
    owner_handle: string | null; owner_name: string | null; owner_email: string | null; summary: string | null;
    before_data: Record<string, unknown> | null; after_data: Record<string, unknown> | null; done_by: string | null;
    done_by_handle: string | null; done_by_kind: HistoryDoneBy; item_created_at: string | null; created_at: string;
    owner_exists: boolean; total_count: number;
  }[];
  return {
    total: rows.length ? num(rows[0].total_count) : 0,
    items: rows.map<HistoryEntry>((row) => ({
      id: num(row.id),
      action: row.action,
      itemType: row.item_type,
      itemId: row.item_id,
      ownerId: row.owner_id,
      ownerHandle: row.owner_handle,
      ownerName: row.owner_name,
      ownerEmail: row.owner_email,
      ownerExists: Boolean(row.owner_exists),
      summary: row.summary ?? '',
      before: row.before_data,
      after: row.after_data,
      doneBy: row.done_by,
      doneByHandle: row.done_by_handle,
      doneByKind: row.done_by_kind,
      itemCreatedAt: row.item_created_at,
      createdAt: row.created_at,
    })),
  };
}

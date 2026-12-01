import { avatarPublicUrl, uploadFile } from '../lib/media';
import { supabase } from '../lib/supabase';
import type { Profile, ProfileSummary, UserSettings } from '../types/models';
import {
  PROFILE_COLUMNS,
  PROFILE_SUMMARY_COLUMNS,
  SETTINGS_COLUMNS,
  toProfile,
  toSettings,
  toSummary,
  type ProfileRow,
  type SettingsRow,
} from './mappers';

export async function fetchProfileById(id: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toProfile(data as ProfileRow) : null;
}

export async function fetchProfileByHandle(handle: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('handle', handle.toLowerCase())
    .maybeSingle();
  if (error) throw error;
  return data ? toProfile(data as ProfileRow) : null;
}

export async function fetchSettings(userId: string): Promise<UserSettings> {
  const { data, error } = await supabase
    .from('user_settings')
    .select('chronological_feed, hide_like_counts, notify_likes_replies, weekly_digest')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return toSettings(data as SettingsRow | null);
}

export async function updateSetting(userId: string, key: keyof UserSettings, value: boolean) {
  const { error } = await supabase
    .from('user_settings')
    .update({ [SETTINGS_COLUMNS[key]]: value, updated_at: new Date().toISOString() })
    .eq('user_id', userId);
  if (error) throw error;
}

export interface ProfileChanges {
  displayName?: string;
  handle?: string;
  bio?: string;
  location?: string;
  avatarUrl?: string | null;
  isPrivate?: boolean;
  deactivatedAt?: string | null;
}

export async function updateProfile(userId: string, changes: ProfileChanges): Promise<Profile> {
  const row: Record<string, unknown> = {};
  if (changes.displayName !== undefined) row.display_name = changes.displayName.trim();
  if (changes.handle !== undefined) row.handle = changes.handle;
  if (changes.bio !== undefined) row.bio = changes.bio.trim();
  if (changes.location !== undefined) row.location = changes.location.trim();
  if (changes.avatarUrl !== undefined) row.avatar_url = changes.avatarUrl;
  if (changes.isPrivate !== undefined) row.is_private = changes.isPrivate;
  if (changes.deactivatedAt !== undefined) row.deactivated_at = changes.deactivatedAt;

  const { data, error } = await supabase.from('profiles').update(row).eq('id', userId).select(PROFILE_COLUMNS).single();
  if (error) {
    if (error.code === '23505') throw new Error('That username is taken. Try another one.');
    throw error;
  }
  return toProfile(data as ProfileRow);
}

export async function isHandleAvailable(handle: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('handle_available', { p_handle: handle });
  if (error) throw error;
  return Boolean(data);
}

export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const path = await uploadFile('avatar', userId, file);
  return avatarPublicUrl(path);
}

export interface ProfileStats {
  posts: number;
  followers: number;
  following: number;
}

export async function fetchProfileStats(userId: string): Promise<ProfileStats> {
  const count = { count: 'exact' as const, head: true };
  const [posts, followers, following] = await Promise.all([
    supabase.from('posts').select('id', count).eq('author_id', userId),
    supabase.from('follows').select('follower_id', count).eq('following_id', userId).eq('status', 'accepted'),
    supabase.from('follows').select('following_id', count).eq('follower_id', userId).eq('status', 'accepted'),
  ]);
  const failed = posts.error ?? followers.error ?? following.error;
  if (failed) throw failed;
  return { posts: posts.count ?? 0, followers: followers.count ?? 0, following: following.count ?? 0 };
}

/** Newest members the viewer doesn't follow yet. */
export async function fetchSuggestions(excludeIds: string[], limit = 3): Promise<ProfileSummary[]> {
  let request = supabase
    .from('profiles')
    .select(PROFILE_SUMMARY_COLUMNS)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (excludeIds.length) request = request.not('id', 'in', `(${excludeIds.join(',')})`);
  const { data, error } = await request;
  if (error) throw error;
  return (data as ProfileRow[]).map(toSummary);
}

/** People search by name or @handle (special characters are stripped so the query stays safe). */
export async function searchProfiles(query: string, limit = 20): Promise<ProfileSummary[]> {
  const term = query.replace(/^@+/, '').replace(/[^\p{L}\p{N}\s._-]/gu, '').trim().slice(0, 40);
  if (!term) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_SUMMARY_COLUMNS)
    .or(`handle.ilike.%${term}%,display_name.ilike.%${term}%`)
    .order('handle')
    .limit(limit);
  if (error) throw error;
  return (data as ProfileRow[]).map(toSummary);
}

export type HandleStatus = 'available' | 'taken' | 'current' | 'reserved' | 'invalid';

/** Live username check (same rules as the database). */
export async function checkHandle(handle: string): Promise<HandleStatus> {
  const { data, error } = await supabase.rpc('check_handle', { p_handle: handle });
  if (error) throw error;
  return data as HandleStatus;
}

/** Change your own username; returns the saved (lowercase) name. */
export async function changeHandle(handle: string): Promise<string> {
  const { data, error } = await supabase.rpc('change_handle', { p_handle: handle });
  if (error) throw error;
  return data as string;
}

/** An old username → the person's current one (for old profile links). */
export async function resolveHandle(handle: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('resolve_handle', { p_handle: handle });
  if (error) return null;
  return (data as string | null) ?? null;
}

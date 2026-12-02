import { supabase } from '../lib/supabase';
import type { FollowRequest, FollowStatus } from '../types/models';
import { PROFILE_SUMMARY_COLUMNS, toSummary, type ProfileRow } from './mappers';

export async function fetchFollowStatus(viewerId: string, targetId: string): Promise<FollowStatus> {
  const { data, error } = await supabase
    .from('follows')
    .select('status')
    .eq('follower_id', viewerId)
    .eq('following_id', targetId)
    .maybeSingle();
  if (error) throw error;
  return (data?.status as FollowStatus | undefined) ?? 'none';
}

/** Ids the viewer follows or has asked to follow. */
export async function fetchFollowingIds(viewerId: string): Promise<Map<string, FollowStatus>> {
  const { data, error } = await supabase.from('follows').select('following_id, status').eq('follower_id', viewerId);
  if (error) throw error;
  return new Map((data ?? []).map((row: { following_id: string; status: FollowStatus }) => [row.following_id, row.status]));
}

/** Returns the new status: "accepted" for public accounts, "pending" for private ones. */
export async function follow(viewerId: string, targetId: string): Promise<FollowStatus> {
  const { data, error } = await supabase
    .from('follows')
    .insert({ follower_id: viewerId, following_id: targetId })
    .select('status')
    .single();
  if (error) {
    if (error.code === '23505') return fetchFollowStatus(viewerId, targetId);
    throw error;
  }
  return data.status as FollowStatus;
}

export async function unfollow(viewerId: string, targetId: string) {
  const { error } = await supabase.from('follows').delete().match({ follower_id: viewerId, following_id: targetId });
  if (error) throw error;
}

export async function fetchFollowRequests(userId: string): Promise<FollowRequest[]> {
  const { data, error } = await supabase
    .from('follows')
    .select(`created_at, follower:profiles!follows_follower_id_fkey ( ${PROFILE_SUMMARY_COLUMNS} )`)
    .eq('following_id', userId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as unknown as { created_at: string; follower: ProfileRow | null }[])
    .filter((row) => row.follower)
    .map((row) => ({ createdAt: row.created_at, follower: toSummary(row.follower) }));
}

export async function respondToRequest(userId: string, followerId: string, approve: boolean) {
  const match = { follower_id: followerId, following_id: userId };
  const { error } = approve
    ? await supabase.from('follows').update({ status: 'accepted' }).match(match)
    : await supabase.from('follows').delete().match(match);
  if (error) throw error;
}

export type FollowListKind = 'followers' | 'following';
export interface FollowListEntry {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  isVerified: boolean;
  isPrivate: boolean;
  myStatus: FollowStatus;
  followsMe: boolean;
}
export const FOLLOW_PAGE = 30;

/** Real followers / following from the database (private accounts: approved followers only). */
export async function fetchFollowList(userId: string, kind: FollowListKind, search: string, offset: number): Promise<FollowListEntry[]> {
  const { data, error } = await supabase.rpc('list_follows', {
    p_user: userId,
    p_kind: kind,
    p_search: search || null,
    p_limit: FOLLOW_PAGE,
    p_offset: offset,
  });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: row.id as string,
    handle: row.handle as string,
    displayName: row.display_name as string,
    avatarUrl: (row.avatar_url as string | null) ?? null,
    bio: (row.bio as string | null) ?? '',
    isVerified: Boolean(row.is_verified),
    isPrivate: Boolean(row.is_private),
    myStatus: ((row.my_status as FollowStatus | null) ?? 'none'),
    followsMe: Boolean(row.follows_me),
  }));
}

/** Remove someone who follows you (they are not told). */
export async function removeFollower(userId: string, followerId: string) {
  const { error } = await supabase.from('follows').delete().match({ follower_id: followerId, following_id: userId });
  if (error) throw error;
}

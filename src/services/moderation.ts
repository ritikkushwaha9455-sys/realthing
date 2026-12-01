import { supabase } from '../lib/supabase';
import type { Post, ProfileSummary } from '../types/models';
import { POST_COLUMNS, PROFILE_SUMMARY_COLUMNS, toSummary, type PostRow, type ProfileRow } from './mappers';
import { deletePost, hydratePosts } from './posts';

export type ReportReason = 'spam' | 'harassment' | 'hate' | 'nudity' | 'violence' | 'copyright' | 'privacy' | 'other';

export const REPORT_REASONS: { value: ReportReason; label: string; hint: string }[] = [
  { value: 'spam', label: 'Spam or scam', hint: 'Ads, fake giveaways, misleading links' },
  { value: 'harassment', label: 'Harassment or bullying', hint: 'Targeting or threatening someone' },
  { value: 'hate', label: 'Hate speech', hint: 'Attacks on people for who they are' },
  { value: 'nudity', label: 'Nudity or sexual content', hint: 'Including anything involving minors' },
  { value: 'violence', label: 'Violence or self-harm', hint: 'Threats, graphic violence, encouraging harm' },
  { value: 'copyright', label: 'Copyright', hint: 'Music, video or photos used without permission' },
  { value: 'privacy', label: 'Private information', hint: 'Someone’s address, number or photos shared without consent' },
  { value: 'other', label: 'Something else', hint: 'Tell us more below' },
];

export async function reportPost(postId: string, userId: string, reason: ReportReason, details: string) {
  const { error } = await supabase
    .from('reports')
    .insert({ post_id: postId, reporter_id: userId, reason, details: details.trim() });
  if (error?.code === '23505') throw new Error('You’ve already reported this post. Thanks, we’re on it.');
  if (error) throw error;
}

export async function fetchIsAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin');
  if (error) throw error;
  return Boolean(data);
}

export interface ReportItem {
  id: string;
  reason: ReportReason;
  details: string;
  createdAt: string;
  reporter: ProfileSummary;
}

export interface ReportedPost {
  post: Post;
  reports: ReportItem[];
}

interface ReportRow {
  id: string;
  post_id: string;
  reason: ReportReason;
  details: string;
  created_at: string;
  reporter: ProfileRow | null;
  post: PostRow | null;
}

/** Open reports grouped by post, most-reported first. */
export async function fetchOpenReports(viewerId: string): Promise<ReportedPost[]> {
  const { data, error } = await supabase
    .from('reports')
    .select(
      `id, post_id, reason, details, created_at,
       reporter:profiles!reports_reporter_id_fkey ( ${PROFILE_SUMMARY_COLUMNS} ),
       post:posts ( ${POST_COLUMNS} )`,
    )
    .eq('status', 'open')
    .order('created_at', { ascending: true })
    .limit(300);
  if (error) throw error;

  const rows = (data ?? []) as unknown as ReportRow[];
  const groups = new Map<string, { row: PostRow; reports: ReportItem[] }>();
  for (const row of rows) {
    if (!row.post) continue;
    const group = groups.get(row.post_id) ?? { row: row.post, reports: [] };
    group.reports.push({
      id: row.id,
      reason: row.reason,
      details: row.details,
      createdAt: row.created_at,
      reporter: toSummary(row.reporter),
    });
    groups.set(row.post_id, group);
  }

  const list = [...groups.values()];
  const posts = await hydratePosts(list.map((group) => group.row), viewerId);
  return list
    .map((group, index) => ({ post: posts[index], reports: group.reports }))
    .sort((a, b) => b.reports.length - a.reports.length);
}

/** "Keep post": close every open report about it. */
export async function dismissReports(postId: string) {
  const { error } = await supabase
    .from('reports')
    .update({ status: 'dismissed', resolved_at: new Date().toISOString() })
    .eq('post_id', postId)
    .eq('status', 'open');
  if (error) throw error;
}

/** "Remove post": deletes the post and its files (its reports go with it). */
export const removeReportedPost = (post: Post) => deletePost(post);

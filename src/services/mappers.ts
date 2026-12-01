import type { AppNotification, Comment, PollOption, Post, PostType, Profile, ProfileSummary, UserSettings, VerifiedCategory } from '../types/models';

/* Raw rows as returned by Supabase (snake_case). */
export interface ProfileRow {
  id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  bio?: string;
  location?: string;
  is_private?: boolean;
  deactivated_at?: string | null;
  created_at?: string;
  is_verified?: boolean;
  verified_category?: VerifiedCategory | null;
}

export interface PostRow {
  id: string;
  type: PostType;
  body: string;
  created_at: string;
  media_path: string | null;
  audio_path: string | null;
  song_title: string | null;
  song_artist: string | null;
  poster_path?: string | null;
  like_count: number;
  comment_count: number;
  author: ProfileRow | null;
  poll_options?: { id: string; position: number; label: string; vote_count: number }[] | null;
}

// "*" so new profile columns (like is_verified) appear automatically and never break an older database.
export const PROFILE_SUMMARY_COLUMNS = '*';
export const PROFILE_COLUMNS = '*';

// "*" so new optional columns (like poster_path) appear automatically and never break older databases.
export const POST_COLUMNS = `
  *,
  author:profiles!posts_author_id_fkey ( ${PROFILE_SUMMARY_COLUMNS} ),
  poll_options ( id, position, label, vote_count )
`;

export const toSummary = (row: ProfileRow | null): ProfileSummary => ({
  id: row?.id ?? '',
  handle: row?.handle ?? 'unknown',
  displayName: row?.display_name || 'Someone',
  avatarUrl: row?.avatar_url ?? null,
  isVerified: Boolean(row?.is_verified),
});

export const toProfile = (row: ProfileRow): Profile => ({
  ...toSummary(row),
  bio: row.bio ?? '',
  location: row.location ?? '',
  isPrivate: Boolean(row.is_private),
  deactivatedAt: row.deactivated_at ?? null,
  createdAt: row.created_at ?? new Date().toISOString(),
  verifiedCategory: row.verified_category ?? null,
});

export interface SettingsRow {
  chronological_feed: boolean;
  hide_like_counts: boolean;
  notify_likes_replies: boolean;
  weekly_digest: boolean;
}

export const toSettings = (row: SettingsRow | null): UserSettings => ({
  chronologicalFeed: row?.chronological_feed ?? false,
  hideLikeCounts: row?.hide_like_counts ?? false,
  notifyLikesReplies: row?.notify_likes_replies ?? true,
  weeklyDigest: row?.weekly_digest ?? false,
});

export const SETTINGS_COLUMNS: Record<keyof UserSettings, keyof SettingsRow> = {
  chronologicalFeed: 'chronological_feed',
  hideLikeCounts: 'hide_like_counts',
  notifyLikesReplies: 'notify_likes_replies',
  weeklyDigest: 'weekly_digest',
};

const toPollOptions = (rows: PostRow['poll_options']): PollOption[] =>
  (rows ?? [])
    .map((row) => ({ id: row.id, position: row.position, label: row.label, voteCount: row.vote_count }))
    .sort((a, b) => a.position - b.position);

export const toPost = (row: PostRow): Post => ({
  id: row.id,
  type: row.type,
  body: row.body,
  createdAt: row.created_at,
  author: toSummary(row.author),
  mediaPath: row.media_path,
  audioPath: row.audio_path,
  posterPath: row.poster_path ?? null,
  mediaUrl: null,
  audioUrl: null,
  posterUrl: null,
  songTitle: row.song_title,
  songArtist: row.song_artist,
  likeCount: row.like_count,
  commentCount: row.comment_count,
  pollOptions: toPollOptions(row.poll_options),
  liked: false,
  bookmarked: false,
  myVote: null,
});

export interface CommentRow {
  id: string;
  post_id: string;
  body: string;
  created_at: string;
  parent_id?: string | null;
  edited_at?: string | null;
  author: ProfileRow | null;
}

export const toComment = (row: CommentRow): Comment => ({
  id: row.id,
  postId: row.post_id,
  body: row.body,
  createdAt: row.created_at,
  author: toSummary(row.author),
  parentId: row.parent_id ?? null,
  editedAt: row.edited_at ?? null,
});

export interface NotificationRow {
  id: string;
  kind: AppNotification['kind'];
  created_at: string;
  read_at: string | null;
  excerpt: string | null;
  actor: ProfileRow | null;
  post: { id: string; type: PostType; body: string } | null;
}

export const toNotification = (row: NotificationRow): AppNotification => ({
  id: row.id,
  kind: row.kind,
  createdAt: row.created_at,
  readAt: row.read_at,
  excerpt: row.excerpt,
  actor: toSummary(row.actor),
  post: row.post,
});

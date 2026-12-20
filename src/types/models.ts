export type PostType = 'thought' | 'photo' | 'reel' | 'song' | 'poll';

/** Feed filters, shared by the tabs, the sidebar and the get_feed database function. */
export type FeedFilter = 'all' | 'following' | 'photo' | 'thought' | 'reel' | 'song';

export type VerifiedCategory = 'creator' | 'business' | 'public_figure' | 'organization';

export interface ProfileSummary {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  /** Blue tick, granted only by Realfeed admins. */
  isVerified?: boolean;
}

export interface Profile extends ProfileSummary {
  bio: string;
  location: string;
  isPrivate: boolean;
  deactivatedAt: string | null;
  createdAt: string;
  verifiedCategory: VerifiedCategory | null;
}

export interface UserSettings {
  chronologicalFeed: boolean;
  hideLikeCounts: boolean;
  notifyLikesReplies: boolean;
  weeklyDigest: boolean;
}

export interface PollOption {
  id: string;
  position: number;
  label: string;
  voteCount: number;
}

export interface Post {
  id: string;
  type: PostType;
  body: string;
  createdAt: string;
  author: ProfileSummary;
  mediaPath: string | null;
  posterPath: string | null;
  /** Signed link to a reel's poster frame. */
  posterUrl: string | null;
  audioPath: string | null;
  /** Short-lived signed links for private storage files. */
  mediaUrl: string | null;
  audioUrl: string | null;
  songTitle: string | null;
  songArtist: string | null;
  likeCount: number;
  commentCount: number;
  pollOptions: PollOption[];
  /** Viewer-specific state. */
  liked: boolean;
  bookmarked: boolean;
  myVote: string | null;
}

export interface Comment {
  id: string;
  postId: string;
  body: string;
  createdAt: string;
  author: ProfileSummary;
  parentId: string | null;
  editedAt: string | null;
}

export type FollowStatus = 'none' | 'pending' | 'accepted';

export type NotificationKind = 'like' | 'comment' | 'follow' | 'follow_request' | 'follow_accept' | 'scheduled';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  createdAt: string;
  readAt: string | null;
  excerpt: string | null;
  actor: ProfileSummary;
  post: { id: string; type: PostType; body: string } | null;
}

export interface FollowRequest {
  createdAt: string;
  follower: ProfileSummary;
}

export type MessagePrivacy = 'everyone' | 'following' | 'nobody';

export interface ConversationSummary {
  id: string;
  other: ProfileSummary;
  lastBody: string | null;
  lastSenderId: string | null;
  lastHasImage: boolean;
  lastDeleted: boolean;
  lastAt: string;
  unread: number;
  muted: boolean;
  blockedByMe: boolean;
  otherLastRead: string | null;
}

export interface CallInfo {
  id: string;
  kind: 'voice' | 'video';
  status: 'ended' | 'missed' | 'declined' | 'failed';
  seconds: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  clientId: string;
  body: string;
  imagePath: string | null;
  imageUrl: string | null;
  createdAt: string;
  editedAt: string | null;
  deletedAt: string | null;
  replyToId: string | null;
  /** A call line ("Missed voice call", "Video call · 2:31"), written by the server. */
  call?: CallInfo | null;
  /** Only for messages this device is sending. */
  status?: 'sending' | 'failed';
  localFile?: File | null;
}

/** What the other person's app has confirmed: received (Delivered) and opened (Seen). */
export interface ChatReceipt {
  deliveredUpTo: string | null;
  seenUpTo: string | null;
}

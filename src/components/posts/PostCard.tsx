import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useRequireUser } from '../../hooks/useRequireUser';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { deletePost, setBookmark, setLike, votePoll } from '../../services/posts';
import type { Post } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
import { PollOptions } from './PollOptions';
import { ReportDialog } from './ReportDialog';
import { ReelPlayer } from './ReelPlayer';
import { SongPlayer } from './SongPlayer';
import { UserName } from '../ui/UserName';

const MUTED = 'text-on-surface-variant';
const HOVER = 'hover:text-on-surface';

interface PostCardProps {
  post: Post;
  onChange: (post: Post) => void;
  onDeleted?: (post: Post) => void;
  /** Optional label on photo cards, e.g. "Saved by you". */
  badge?: string;
}

export function PostCard({ post, onChange, onDeleted, badge }: PostCardProps) {
  const { user, settings, isAdmin } = useAuth();
  const { toast } = useToast();
  const requireUser = useRequireUser();
  const pending = useRef(new Set<string>());
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [reporting, setReporting] = useState(false);

  const isOwner = user?.id === post.author.id;
  // Admins can delete anyone's post straight from the feed.
  const canDelete = isOwner || isAdmin;
  const hideLikeCounts = settings?.hideLikeCounts ?? false;

  /** Optimistic update: show the change now, undo it if saving fails. */
  async function act(key: string, optimistic: Post, save: () => Promise<void>, failure: string) {
    if (pending.current.has(key)) return;
    pending.current.add(key);
    onChange(optimistic);
    try {
      await save();
    } catch (error) {
      console.error(error);
      onChange(post);
      toast(failure);
    } finally {
      pending.current.delete(key);
    }
  }

  function toggleLike() {
    const userId = requireUser();
    if (!userId) return;
    const liked = !post.liked;
    void act(
      'like',
      { ...post, liked, likeCount: Math.max(0, post.likeCount + (liked ? 1 : -1)) },
      () => setLike(post.id, userId, liked),
      'That like didn’t save. Try again.',
    );
  }

  function toggleBookmark() {
    const userId = requireUser();
    if (!userId) return;
    const bookmarked = !post.bookmarked;
    void act('bookmark', { ...post, bookmarked }, async () => {
      await setBookmark(post.id, userId, bookmarked);
      toast(bookmarked ? 'Saved' : 'Removed from saved');
    }, 'That didn’t save. Try again.');
  }

  function vote(optionId: string) {
    const userId = requireUser();
    if (!userId || post.myVote) return;
    void act(
      'vote',
      {
        ...post,
        myVote: optionId,
        pollOptions: post.pollOptions.map((option) =>
          option.id === optionId ? { ...option, voteCount: option.voteCount + 1 } : option,
        ),
      },
      () => votePoll(post.id, optionId, userId),
      'Your vote didn’t save. Try again.',
    );
  }

  async function share() {
    const url = `${window.location.origin}/post/${post.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${post.author.displayName} on realfeed.`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    } catch (error) {
      if ((error as DOMException)?.name !== 'AbortError') toast('Sharing isn’t available here. Copy the link from the address bar.');
    }
  }

  async function remove() {
    try {
      await deletePost(post);
      setConfirmingDelete(false);
      onDeleted?.(post);
      toast('Post deleted');
    } catch (error) {
      toast(errorMessage(error, 'That post couldn’t be deleted. Try again.'));
    }
  }

  const author = (
    <div className="flex min-w-0 items-center gap-sm">
      <Link to={`/u/${post.author.handle}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
        <Avatar name={post.author.displayName} url={post.author.avatarUrl} />
      </Link>
      <div className="min-w-0">
        <h3 className="flex min-w-0 items-center gap-1 font-title text-title-md">
          <Link to={`/u/${post.author.handle}`} className="min-w-0 rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <UserName user={post.author} />
          </Link>
        </h3>
        <p className={`font-body text-body-sm ${MUTED}`}>
          <Link to={`/post/${post.id}`} className="rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <time dateTime={post.createdAt} title={new Date(post.createdAt).toLocaleString()}>
              {timeAgo(post.createdAt)}
            </time>
          </Link>
        </p>
      </div>
    </div>
  );

  const footer = (
    <footer className={`flex items-center justify-between pt-xs ${MUTED}`}>
      <div className="flex items-center gap-md">
        <button
          type="button"
          onClick={toggleLike}
          aria-pressed={post.liked}
          aria-label={hideLikeCounts ? 'Like' : `Like, ${post.likeCount} ${post.likeCount === 1 ? 'like' : 'likes'}`}
          className={`post-action ${HOVER}`}
        >
          <Icon name="favorite" filled={post.liked} className={`text-[18px] ${post.liked ? 'text-like' : ''}`} />
          {!hideLikeCounts && <span className="font-body text-body-sm tabular-nums">{formatCount(post.likeCount)}</span>}
        </button>
        <Link
          to={`/post/${post.id}#comments`}
          aria-label={`Replies, ${post.commentCount}`}
          className={`post-action ${HOVER}`}
        >
          <Icon name="chat_bubble_outline" className="text-[18px]" />
          <span className="font-body text-body-sm tabular-nums">{formatCount(post.commentCount)}</span>
        </Link>
        <button type="button" onClick={share} aria-label="Share post" className={`post-action ${HOVER}`}>
          <Icon name="ios_share" className="text-[18px]" />
        </button>
      </div>
      <div className="flex items-center gap-md">
        {!isOwner && isAdmin && (
          <button type="button" onClick={() => setConfirmingDelete(true)} aria-label="Delete post (admin)" title="Delete post (admin)" className={`post-action ${HOVER} text-error`}>
            <Icon name="delete" className="text-[18px]" />
          </button>
        )}
        {isOwner ? (
          <button type="button" onClick={() => setConfirmingDelete(true)} aria-label="Delete post" className={`post-action ${HOVER}`}>
            <Icon name="delete" className="text-[18px]" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => requireUser() && setReporting(true)}
            aria-label="Report post"
            title="Report post"
            className={`post-action ${HOVER}`}
          >
            <Icon name="flag" className="text-[18px]" />
          </button>
        )}
        <button
          type="button"
          onClick={toggleBookmark}
          aria-pressed={post.bookmarked}
          aria-label={post.bookmarked ? 'Remove from saved' : 'Save post'}
          className={`post-action ${HOVER}`}
        >
          <Icon name="bookmark" filled={post.bookmarked} className="text-[18px]" />
        </button>
      </div>
    </footer>
  );

  let card: ReactNode;
  const surfaceCard =
    '-mx-md overflow-hidden border-y border-outline-variant bg-surface text-on-surface transition-shadow duration-state-change sm:mx-0 sm:rounded-lg sm:border sm:shadow-sm sm:hover:shadow-md';
  // Captions are optional for photos, reels and songs.
  const caption = post.body.trim() ? (
    <p className="whitespace-pre-line break-words text-pretty font-body text-body-md text-on-surface">{post.body}</p>
  ) : null;
  const header = <header className="flex items-center justify-between gap-sm">{author}</header>;

  switch (post.type) {
    case 'photo':
      card = (
        <article className={surfaceCard}>
          <div className="flex flex-col gap-sm p-md pb-sm">
            {header}
            {caption}
          </div>
          <div className="relative bg-surface-secondary">
            {post.mediaUrl ? (
              <img src={post.mediaUrl} alt={post.body.trim() ? post.body.slice(0, 120) : `Photo shared by ${post.author.displayName}`} loading="lazy" decoding="async" className="max-h-[32rem] w-full object-cover" />
            ) : (
              <MediaUnavailable label="This photo isn’t available right now." />
            )}
            {badge && (
              <span className="absolute left-3 top-3 rounded-full bg-surface/90 px-2.5 py-1 font-label text-label-sm text-on-surface shadow-sm">
                {badge}
              </span>
            )}
          </div>
          <div className="px-md pb-sm pt-xs">{footer}</div>
        </article>
      );
      break;

    case 'reel':
      card = (
        <article className={surfaceCard}>
          <div className="flex flex-col gap-sm p-md pb-sm">
            {header}
            {caption}
          </div>
          {post.mediaUrl ? (
            <ReelPlayer src={post.mediaUrl} poster={post.posterUrl} label={`video by @${post.author.handle}`} />
          ) : (
            <div className="overflow-hidden sm:mx-md sm:rounded-md">
              <MediaUnavailable label="This reel isn’t available right now." />
            </div>
          )}
          <div className="px-md pb-sm pt-xs">{footer}</div>
        </article>
      );
      break;

    case 'song':
      card = (
        <article className={surfaceCard}>
          <div className="flex flex-col gap-sm p-md">
            {header}
            {caption}
            <SongPlayer src={post.audioUrl} title={post.songTitle ?? 'Untitled'} artist={post.songArtist} coverUrl={post.mediaUrl} />
            {footer}
          </div>
        </article>
      );
      break;

    case 'poll':
      card = (
        <article className={surfaceCard}>
          <div className="flex flex-col gap-sm p-md">
            {header}
            <p className="text-pretty font-title text-title-md text-on-surface">{post.body}</p>
            <PollOptions post={post} isOwner={isOwner} onVote={vote} />
            {footer}
          </div>
        </article>
      );
      break;

    default:
      card = (
        <article className={surfaceCard}>
          <div className="flex flex-col gap-sm p-md">
            {header}
            <p className="whitespace-pre-line break-words text-pretty font-body text-body-lg text-on-surface">{post.body}</p>
            {footer}
          </div>
        </article>
      );
  }

  return (
    <>
      {card}
      {!isOwner && user && (
        <ReportDialog open={reporting} postId={post.id} authorName={post.author.displayName} onClose={() => setReporting(false)} />
      )}
      {canDelete && (
        <ConfirmDialog
          open={confirmingDelete}
          title="Delete this post?"
          message="It will be removed for everyone, along with its likes and replies. This can’t be undone."
          confirmLabel="Delete post"
          danger
          onConfirm={remove}
          onClose={() => setConfirmingDelete(false)}
        />
      )}
    </>
  );
}

function MediaUnavailable({ label }: { label: string }) {
  return (
    <div className="flex h-64 items-center justify-center bg-surface-secondary px-md text-center font-body text-body-sm text-on-surface-variant">
      {label}
    </div>
  );
}

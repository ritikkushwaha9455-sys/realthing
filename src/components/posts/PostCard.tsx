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

interface Tone {
  card: string;
  muted: string;
  hover: string;
  likeHover: string;
}

const SURFACE: Tone = {
  card: 'bg-surface text-on-surface',
  muted: 'text-on-surface-variant',
  hover: 'hover:text-on-surface',
  likeHover: 'hover:text-accent',
};
const PINK: Tone = {
  card: 'bg-brand-pink text-on-brand-pink',
  muted: 'text-on-brand-pink-muted',
  hover: 'hover:text-on-brand-pink',
  likeHover: 'hover:text-accent',
};
const LIME: Tone = {
  card: 'bg-brand-lime text-on-brand-lime',
  muted: 'text-on-brand-lime/75',
  hover: 'hover:opacity-75',
  likeHover: 'hover:opacity-75',
};

/** Thoughts alternate pink and lime like the design; the same post always gets the same colour. */
function thoughtTone(id: string): Tone {
  let sum = 0;
  for (const char of id) sum += char.charCodeAt(0);
  return sum % 2 === 0 ? PINK : LIME;
}

interface PostCardProps {
  post: Post;
  onChange: (post: Post) => void;
  onDeleted?: (post: Post) => void;
  /** Label on photo cards, e.g. "Saved by you". */
  badge?: string;
}

export function PostCard({ post, onChange, onDeleted, badge }: PostCardProps) {
  const { user, settings } = useAuth();
  const { toast } = useToast();
  const requireUser = useRequireUser();
  const pending = useRef(new Set<string>());
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [reporting, setReporting] = useState(false);

  const isOwner = user?.id === post.author.id;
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

  const tone = post.type === 'poll' ? LIME : post.type === 'thought' ? thoughtTone(post.id) : SURFACE;

  const author = (
    <div className="flex min-w-0 items-center gap-sm">
      <Link to={`/u/${post.author.handle}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
        <Avatar name={post.author.displayName} url={post.author.avatarUrl} />
      </Link>
      <div className="min-w-0">
        <h3 className="truncate font-title text-title-md">
          <Link to={`/u/${post.author.handle}`} className="rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {post.author.displayName}
          </Link>
        </h3>
        <p className={`font-body text-body-sm ${tone.muted}`}>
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
    <footer className={`flex items-center justify-between pt-xs ${tone.muted}`}>
      <div className="flex items-center gap-md">
        <button
          type="button"
          onClick={toggleLike}
          aria-pressed={post.liked}
          aria-label={hideLikeCounts ? 'Like' : `Like, ${post.likeCount} ${post.likeCount === 1 ? 'like' : 'likes'}`}
          className={`post-action ${tone.likeHover} ${post.liked ? 'text-accent' : ''}`}
        >
          <Icon name="favorite" filled={post.liked} className="text-[18px]" />
          {!hideLikeCounts && <span className="font-body text-body-sm tabular-nums">{formatCount(post.likeCount)}</span>}
        </button>
        <Link
          to={`/post/${post.id}#comments`}
          aria-label={`Replies, ${post.commentCount}`}
          className={`post-action ${tone.hover}`}
        >
          <Icon name="chat_bubble_outline" className="text-[18px]" />
          <span className="font-body text-body-sm tabular-nums">{formatCount(post.commentCount)}</span>
        </Link>
        <button type="button" onClick={share} aria-label="Share post" className={`post-action ${tone.hover}`}>
          <Icon name="ios_share" className="text-[18px]" />
        </button>
      </div>
      <div className="flex items-center gap-md">
        {isOwner ? (
          <button type="button" onClick={() => setConfirmingDelete(true)} aria-label="Delete post" className={`post-action ${tone.hover}`}>
            <Icon name="delete" className="text-[18px]" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => requireUser() && setReporting(true)}
            aria-label="Report post"
            title="Report post"
            className={`post-action ${tone.hover}`}
          >
            <Icon name="flag" className="text-[18px]" />
          </button>
        )}
        <button
          type="button"
          onClick={toggleBookmark}
          aria-pressed={post.bookmarked}
          aria-label={post.bookmarked ? 'Remove from saved' : 'Save post'}
          className={`post-action ${tone.hover}`}
        >
          <Icon name="bookmark" filled={post.bookmarked} className="text-[18px]" />
        </button>
      </div>
    </footer>
  );

  let card: ReactNode;
  const surfaceCard =
    'overflow-hidden rounded-lg border border-outline-variant bg-surface text-on-surface shadow-sm transition-shadow duration-state-change hover:shadow-md';
  const body = <p className="whitespace-pre-line text-pretty font-body text-body-md">{post.body}</p>;

  switch (post.type) {
    case 'photo':
      card = (
        <article className={surfaceCard}>
          <div className="relative">
            {post.mediaUrl ? (
              <img src={post.mediaUrl} alt={`Photo shared by ${post.author.displayName}`} loading="lazy" decoding="async" className="h-64 w-full object-cover" />
            ) : (
              <MediaUnavailable label="This photo isn’t available right now." />
            )}
            <span className="absolute left-3 top-3 rounded-full bg-surface px-2.5 py-1 font-label text-label-sm uppercase text-on-surface shadow-sm">
              {badge ?? 'Real moments ↗'}
            </span>
          </div>
          <div className="flex flex-col gap-sm p-md">
            <header className="flex items-center gap-sm">{author}</header>
            {body}
            {footer}
          </div>
        </article>
      );
      break;

    case 'reel':
      card = (
        <article className={surfaceCard}>
          <div className="flex flex-col gap-sm p-md pb-sm">
            <header className="flex items-center justify-between gap-sm">
              {author}
              <span className="shrink-0 font-label text-label-sm uppercase text-on-surface-variant">Reel</span>
            </header>
            {body}
          </div>
          {post.mediaUrl ? (
            <ReelPlayer src={post.mediaUrl} label={`reel by ${post.author.displayName}`} />
          ) : (
            <div className="mx-md overflow-hidden rounded-md">
              <MediaUnavailable label="This reel isn’t available right now." />
            </div>
          )}
          <div className="p-md">{footer}</div>
        </article>
      );
      break;

    case 'song':
      card = (
        <article className={surfaceCard}>
          <div className="flex flex-col gap-md p-md">
            <header className="flex items-center justify-between gap-sm">
              {author}
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-1 font-label text-label-sm uppercase text-on-surface-variant">
                <Icon name="music_note" className="text-[14px]" />
                Song
              </span>
            </header>
            {body}
            <SongPlayer src={post.audioUrl} title={post.songTitle ?? 'Untitled'} artist={post.songArtist} coverUrl={post.mediaUrl} />
            {footer}
          </div>
        </article>
      );
      break;

    case 'poll':
      card = (
        <article className={`flex flex-col justify-between gap-md rounded-lg border border-outline-variant p-lg ${tone.card}`}>
          <header className="flex items-center justify-between gap-sm">
            {author}
            <span className={`shrink-0 font-label text-label-sm uppercase ${tone.muted}`}>Poll</span>
          </header>
          <p className="text-pretty font-headline text-headline-md">{post.body}</p>
          <PollOptions post={post} isOwner={isOwner} onVote={vote} />
          {footer}
        </article>
      );
      break;

    default:
      card = (
        <article className={`flex flex-col justify-between gap-lg rounded-lg border border-outline-variant p-lg ${tone.card}`}>
          <header className="flex items-center justify-between gap-sm">
            {author}
            <span className={`shrink-0 font-label text-label-sm uppercase ${tone.muted}`}>Thought</span>
          </header>
          <p
            className={`whitespace-pre-line text-pretty ${
              post.body.length > 140 ? 'font-title text-title-lg' : 'font-headline text-headline-md'
            }`}
          >
            {post.body}
          </p>
          {footer}
        </article>
      );
  }

  return (
    <>
      {card}
      {!isOwner && user && (
        <ReportDialog open={reporting} postId={post.id} authorName={post.author.displayName} onClose={() => setReporting(false)} />
      )}
      {isOwner && (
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

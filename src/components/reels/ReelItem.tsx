import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { useRequireUser } from '../../hooks/useRequireUser';
import { errorMessage } from '../../lib/errors';
import { formatCount } from '../../lib/format';
import { setBookmark, setLike } from '../../services/posts';
import { follow, unfollow } from '../../services/social';
import type { FollowStatus, Post } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';

interface ReelItemProps {
  post: Post;
  index: number;
  active: boolean;
  /** Within one of the active reel: keep a video element (and preload it). */
  near: boolean;
  muted: boolean;
  viewerId: string | null;
  followStatus: FollowStatus | null;
  playToggle: number;
  onMutedChange: (muted: boolean, byUser?: boolean) => void;
  /** Reports the video's size once known (used to keep Reels vertical). */
  onShape?: (postId: string, width: number, height: number) => void;
  onChange: (post: Post) => void;
  onFollowChange: (authorId: string, status: FollowStatus) => void;
  onComments: (post: Post) => void;
  onShare: (post: Post) => void;
}

const actionClass =
  'flex flex-col items-center gap-1 rounded-full font-label text-label-sm text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.95)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';
const actionIcon = 'flex h-11 w-11 items-center justify-center rounded-full bg-black/40 backdrop-blur-sm transition-transform active:scale-90 lg:bg-white/10';

export function ReelItem(props: ReelItemProps) {
  const { post, index, active, near, muted, viewerId, followStatus, playToggle, onMutedChange, onShape, onChange, onFollowChange, onComments, onShare } = props;
  const { toast } = useToast();
  const requireUser = useRequireUser();
  const video = useRef<HTMLVideoElement>(null);
  const [userPaused, setUserPaused] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState(0);
  const [flash, setFlash] = useState<'play_arrow' | 'pause' | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [portrait, setPortrait] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  // Only the active reel plays; others pause and rewind.
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (active && !userPaused && document.visibilityState === 'visible') {
      element.play().then(
        () => setNeedsTap(false),
        (error: DOMException) => {
          if (error.name === 'NotAllowedError') {
            if (!muted) onMutedChange(true); // browsers only autoplay muted video
            else setNeedsTap(true);
          }
        },
      );
    } else {
      element.pause();
      if (!active) {
        element.currentTime = 0;
        setProgress(0);
      }
    }
  }, [active, userPaused, muted, attempt, near, onMutedChange]);

  useEffect(() => {
    if (!active) setUserPaused(false);
  }, [active]);

  // Pause when the tab is hidden; resume when it comes back.
  useEffect(() => {
    const onVisibility = () => {
      const element = video.current;
      if (!element || !active) return;
      if (document.visibilityState === 'hidden') element.pause();
      else if (!userPaused) void element.play().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [active, userPaused]);

  // Space bar from the page toggles the active reel.
  const firstToggle = useRef(playToggle);
  useEffect(() => {
    if (playToggle !== firstToggle.current && active) togglePlay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playToggle]);

  function togglePlay() {
    const element = video.current;
    if (!element) return;
    if (element.paused) {
      setUserPaused(false);
      setNeedsTap(false);
      void element.play().catch(() => setNeedsTap(true));
      setFlash('play_arrow');
    } else {
      element.pause();
      setUserPaused(true);
      setFlash('pause');
    }
    window.setTimeout(() => setFlash(null), 600);
  }

  async function toggleLike() {
    const userId = requireUser();
    if (!userId) return;
    const liked = !post.liked;
    const next = { ...post, liked, likeCount: Math.max(0, post.likeCount + (liked ? 1 : -1)) };
    onChange(next);
    try {
      await setLike(post.id, userId, liked);
    } catch (failure) {
      onChange(post);
      toast(errorMessage(failure, 'That didn’t work. Try again.'));
    }
  }

  async function toggleSave() {
    const userId = requireUser();
    if (!userId) return;
    const bookmarked = !post.bookmarked;
    onChange({ ...post, bookmarked });
    try {
      await setBookmark(post.id, userId, bookmarked);
      toast(bookmarked ? 'Saved' : 'Removed from saved');
    } catch (failure) {
      onChange(post);
      toast(errorMessage(failure, 'That didn’t work. Try again.'));
    }
  }

  async function toggleFollow() {
    const userId = requireUser();
    if (!userId) return;
    setFollowBusy(true);
    try {
      if (followStatus && followStatus !== 'none') {
        await unfollow(userId, post.author.id);
        onFollowChange(post.author.id, 'none');
      } else {
        const status = await follow(userId, post.author.id);
        onFollowChange(post.author.id, status);
        toast(status === 'pending' ? 'Follow request sent' : `Following ${post.author.displayName}`);
      }
    } catch (failure) {
      toast(errorMessage(failure, 'That didn’t work. Try again.'));
    } finally {
      setFollowBusy(false);
    }
  }

  const isOwn = viewerId === post.author.id;
  const longCaption = post.body.length > 90 || post.body.includes('\n');

  return (
    <section
      data-index={index}
      aria-label={`Reel ${index + 1} by ${post.author.displayName}`}
      className="relative flex h-full w-full shrink-0 snap-start items-center justify-center [scroll-snap-stop:always]"
    >
      <div className="relative h-full w-full overflow-hidden bg-black lg:aspect-[9/16] lg:h-[calc(100%-2rem)] lg:w-auto lg:rounded-xl">
        {near && post.mediaUrl && !failed ? (
          <video
            key={attempt}
            ref={video}
            src={post.mediaUrl}
            poster={post.posterUrl ?? undefined}
            muted={muted}
            loop
            playsInline
            preload={active ? 'auto' : 'metadata'}
            aria-label={`Video by ${post.author.displayName}`}
            onLoadedMetadata={(event) => {
              const { videoWidth, videoHeight } = event.currentTarget;
              setPortrait(videoWidth / videoHeight < 0.8);
              if (videoWidth && videoHeight) onShape?.(post.id, videoWidth, videoHeight);
            }}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => setBuffering(false)}
            onCanPlay={() => setBuffering(false)}
            onTimeUpdate={(event) => {
              const { currentTime, duration } = event.currentTarget;
              if (duration) setProgress(currentTime / duration);
            }}
            onError={() => setFailed(true)}
            className={`h-full w-full ${portrait ? 'object-cover' : 'object-contain'}`}
          />
        ) : post.posterUrl && !failed ? (
          <img src={post.posterUrl} alt="" className="h-full w-full object-cover" />
        ) : null}

        {/* Tap anywhere on the video to pause/play */}
        {!failed && (
          <button type="button" onClick={togglePlay} aria-label={userPaused ? 'Play' : 'Pause'} className="absolute inset-0 z-0 cursor-pointer focus-visible:outline-none" tabIndex={-1} />
        )}

        {flash && (
          <span className="pointer-events-none absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white">
            <Icon name={flash} className="text-[34px]" />
          </span>
        )}
        {(needsTap || (userPaused && !flash)) && !failed && (
          <button type="button" onClick={togglePlay} className="absolute left-1/2 top-1/2 z-10 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white" aria-label="Play">
            <Icon name="play_arrow" className="text-[34px]" />
          </button>
        )}
        {buffering && active && !failed && (
          <span role="status" className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white">
            <Icon name="progress_activity" className="animate-spin text-[34px]" />
            <span className="sr-only">Loading video…</span>
          </span>
        )}
        {failed && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-sm p-lg text-center text-white">
            <Icon name="error" className="text-[34px]" />
            <p className="font-body text-body-md">This reel can’t be played right now.</p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setAttempt((value) => value + 1);
              }}
              className="rounded-full border border-white/70 px-md py-1.5 font-label text-label-lg"
            >
              Try again
            </button>
          </div>
        )}

        {/* Mute */}
        <button
          type="button"
          onClick={() => onMutedChange(!muted, true)}
          aria-label={muted ? 'Turn sound on' : 'Mute'}
          aria-pressed={!muted}
          className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          style={{ top: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
        >
          <Icon name={muted ? 'volume_off' : 'volume_up'} className="text-[18px]" />
        </button>

        {/* Creator + caption */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-md pb-md pt-16 pr-20 text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.8)] lg:pr-md">
          <div className="pointer-events-auto flex items-center gap-sm">
            <Link to={`/u/${post.author.handle}`} className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white" aria-label={`${post.author.displayName}’s profile`}>
              <Avatar name={post.author.displayName} url={post.author.avatarUrl} className="h-9 w-9 ring-1 ring-white/60" />
            </Link>
            <Link to={`/u/${post.author.handle}`} className="min-w-0 font-label text-label-lg hover:underline">
              <UserName user={post.author} />
            </Link>
            {!isOwn && (
              <button
                type="button"
                onClick={toggleFollow}
                disabled={followBusy}
                className="shrink-0 rounded-md border border-white/80 px-sm py-0.5 font-label text-label-md hover:bg-white/10 disabled:opacity-60"
              >
                {followStatus === 'accepted' ? 'Following' : followStatus === 'pending' ? 'Requested' : 'Follow'}
              </button>
            )}
          </div>
          {post.body && (
            <div className="pointer-events-auto mt-xs">
              <p className={`whitespace-pre-line break-words font-body text-body-md ${expanded ? '' : 'line-clamp-2'}`}>{post.body}</p>
              {longCaption && (
                <button type="button" onClick={() => setExpanded((value) => !value)} className="font-label text-label-md text-white/80 hover:text-white">
                  {expanded ? 'less' : 'more'}
                </button>
              )}
            </div>
          )}
          <div className="pointer-events-none mt-sm h-0.5 w-full overflow-hidden rounded-full bg-white/25" role="progressbar" aria-label="Playback" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="h-full bg-white" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>

        {/* Actions: inside the video on phones */}
        <div className="absolute bottom-24 right-2 z-10 flex flex-col items-center gap-md lg:hidden">{actions()}</div>
      </div>

      {/* Actions: beside the video on computers */}
      <div className="absolute bottom-8 left-1/2 hidden translate-x-[calc(28.125vh_+_0.75rem)] flex-col items-center gap-md lg:flex">
        {actions()}
      </div>
    </section>
  );

  function actions() {
    return (
      <>
        <button type="button" onClick={toggleLike} aria-pressed={post.liked} aria-label={`Like, ${post.likeCount} likes`} className={actionClass}>
          <span className={actionIcon}>
            <Icon name="favorite" filled={post.liked} className={`text-[26px] ${post.liked ? 'text-like' : ''}`} />
          </span>
          {formatCount(post.likeCount)}
        </button>
        <button type="button" onClick={() => onComments(post)} aria-label={`Comments, ${post.commentCount}`} className={actionClass}>
          <span className={actionIcon}>
            <Icon name="chat_bubble_outline" className="text-[26px]" />
          </span>
          {formatCount(post.commentCount)}
        </button>
        <button type="button" onClick={() => onShare(post)} aria-label="Share" className={actionClass}>
          <span className={actionIcon}>
            <Icon name="ios_share" className="text-[24px]" />
          </span>
          Share
        </button>
        <button type="button" onClick={toggleSave} aria-pressed={post.bookmarked} aria-label={post.bookmarked ? 'Saved' : 'Save'} className={actionClass}>
          <span className={actionIcon}>
            <Icon name="bookmark" filled={post.bookmarked} className="text-[24px]" />
          </span>
          {post.bookmarked ? 'Saved' : 'Save'}
        </button>
      </>
    );
  }
}

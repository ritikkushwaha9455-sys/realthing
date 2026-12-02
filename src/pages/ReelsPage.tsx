import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ReelCommentsSheet } from '../components/reels/ReelCommentsSheet';
import { ReelItem } from '../components/reels/ReelItem';
import { ReelShareSheet } from '../components/reels/ReelShareSheet';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { useComposer } from '../context/ComposerContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { fetchFeed, fetchPost } from '../services/posts';
import { fetchFollowingIds } from '../services/social';
import { setSoundPref, soundPref } from '../lib/sound';
import type { FollowStatus, Post } from '../types/models';

const LAST_KEY = 'realfeed.reels.last';
const isReel = (post: Post) => post.type === 'reel' && Boolean(post.mediaUrl);
const session = {
  get: (key: string) => {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string) => {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      /* private mode */
    }
  },
};

/** Full-screen vertical reels: videos only, one at a time, swipe / wheel / arrow keys to move. */
export function ReelsPage() {
  usePageMeta('Reels · realfeed.', 'Short videos from people on realfeed.');
  const { user } = useAuth();
  const viewerId = user?.id ?? null;
  const { openComposer } = useComposer();
  const [params] = useSearchParams();
  const startId = params.get('id') ?? session.get(LAST_KEY);

  const [reels, setReels] = useState<Post[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [active, setActive] = useState(0);
  // Sound on by default (shared with the feed); the browser may still force muted playback.
  const [muted, setMuted] = useState(() => soundPref() === 'off');
  const [following, setFollowing] = useState<Map<string, FollowStatus>>(new Map());
  const [commentsFor, setCommentsFor] = useState<Post | null>(null);
  const [shareFor, setShareFor] = useState<Post | null>(null);
  const [playToggle, setPlayToggle] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const jumped = useRef(false);

  // First page (+ the reel from a shared link, if it isn't in it).
  useEffect(() => {
    let active = true;
    setStatus('loading');
    offset.current = 0;
    jumped.current = false;
    (async () => {
      const page = await fetchFeed({ filter: 'reel', order: 'latest', query: '', offset: 0 }, viewerId);
      offset.current = page.posts.length;
      let list = page.posts.filter(isReel);
      const linked = params.get('id');
      if (linked && !list.some((post) => post.id === linked)) {
        const extra = await fetchPost(linked, viewerId).catch(() => null);
        if (extra && isReel(extra)) list = [extra, ...list];
      }
      return { list, hasMore: page.hasMore };
    })()
      .then(({ list, hasMore: more }) => {
        if (!active) return;
        setReels(list);
        setHasMore(more);
        setStatus('ready');
      })
      .catch(() => active && setStatus('error'));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerId]);

  useEffect(() => {
    if (!viewerId) return;
    fetchFollowingIds(viewerId)
      .then(setFollowing)
      .catch(() => undefined);
  }, [viewerId]);

  // Open at the shared/last reel.
  useEffect(() => {
    if (status !== 'ready' || jumped.current) return;
    jumped.current = true;
    const index = startId ? reels.findIndex((post) => post.id === startId) : -1;
    if (index > 0) {
      requestAnimationFrame(() => {
        scroller.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'start' });
        setActive(index);
      });
    }
  }, [status, reels, startId]);

  // The reel that fills most of the screen is the active one.
  useEffect(() => {
    const root = scroller.current;
    if (!root || status !== 'ready') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            setActive(Number((entry.target as HTMLElement).dataset.index));
          }
        }
      },
      { root, threshold: [0.6] },
    );
    root.querySelectorAll('[data-index]').forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [status, reels.length]);

  useEffect(() => {
    const current = reels[active];
    if (current) session.set(LAST_KEY, current.id);
  }, [active, reels]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const page = await fetchFeed({ filter: 'reel', order: 'latest', query: '', offset: offset.current }, viewerId);
      offset.current += page.posts.length;
      setReels((list) => [...list, ...page.posts.filter((post) => isReel(post) && !list.some((item) => item.id === post.id))]);
      setHasMore(page.hasMore);
    } catch {
      /* the next scroll tries again */
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, viewerId]);

  useEffect(() => {
    if (status === 'ready' && active >= reels.length - 3) void loadMore();
  }, [active, reels.length, status, loadMore]);

  const go = useCallback((index: number) => {
    const target = scroller.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  // Keyboard: ↑/↓ (PageUp/PageDown, k/j) to move, Space to pause, m to mute.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (commentsFor || shareFor || target.closest('input, textarea, dialog, [contenteditable="true"]')) return;
      if (['ArrowDown', 'PageDown', 'j'].includes(event.key)) {
        event.preventDefault();
        go(Math.min(active + 1, reels.length - 1));
      } else if (['ArrowUp', 'PageUp', 'k'].includes(event.key)) {
        event.preventDefault();
        go(Math.max(active - 1, 0));
      } else if (event.key === ' ' && target.tagName !== 'BUTTON') {
        event.preventDefault();
        setPlayToggle((value) => value + 1);
      } else if (event.key === 'm') {
        setMuted((value) => {
          setSoundPref(value ? 'on' : 'off');
          return !value;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, reels.length, go, commentsFor, shareFor]);


  // The viewer owns the screen: stop the page behind it from scrolling.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Stable callbacks, so scrolling re-renders only the reels whose props really changed.
  const replace = useCallback((next: Post) => setReels((list) => list.map((post) => (post.id === next.id ? next : post))), []);
  const onFollowChange = useCallback((authorId: string, value: FollowStatus) => setFollowing((map) => new Map(map).set(authorId, value)), []);
  const onMutedChange = useCallback((value: boolean, byUser = false) => {
    setMuted(value);
    if (byUser) setSoundPref(value ? 'off' : 'on'); // only a person's choice is remembered
  }, []);

  // Reels are vertical: a landscape video found ahead of you is left out (a shared link still opens it).
  const activeRef = useRef(active);
  activeRef.current = active;
  const onShape = useCallback(
    (id: string, width: number, height: number) => {
      if (width <= height || id === params.get('id')) return;
      setReels((list) => {
        const index = list.findIndex((post) => post.id === id);
        if (index < 0 || index < activeRef.current || list.length <= 1) return list;
        return list.filter((post) => post.id !== id);
      });
    },
    [params],
  );

  return (
    <div className="fixed inset-x-0 top-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] z-[35] bg-black text-white lg:bottom-0" style={{ colorScheme: 'dark' }}>
      <h1 className="sr-only">Reels</h1>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-sm px-md py-sm" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}>
        <Link to="/" aria-label="Back to home" className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full bg-black/40 hover:bg-black/60">
          <Icon name="arrow_back" className="text-[20px]" />
        </Link>
        <span className="font-title text-title-lg drop-shadow">Reels</span>
      </div>

      {status === 'loading' && (
        <div className="flex h-full items-center justify-center" role="status">
          <Icon name="progress_activity" className="animate-spin text-[34px]" />
          <span className="sr-only">Loading reels…</span>
        </div>
      )}
      {status === 'error' && (
        <div className="flex h-full flex-col items-center justify-center gap-sm p-lg text-center">
          <p className="font-body text-body-md">Reels didn’t load. Check your connection.</p>
          <button type="button" onClick={() => window.location.reload()} className="rounded-full border border-white/70 px-md py-1.5 font-label text-label-lg">
            Try again
          </button>
        </div>
      )}
      {status === 'ready' && reels.length === 0 && (
        <div className="flex h-full flex-col items-center justify-center gap-sm p-lg text-center">
          <Icon name="movie" className="text-[40px]" />
          <p className="font-title text-title-lg">No reels yet</p>
          <p className="font-body text-body-md text-white/70">Post a video and it shows up here.</p>
          <button type="button" onClick={openComposer} className="mt-xs rounded-full bg-white px-lg py-2 font-label text-label-lg text-black">
            Post a video
          </button>
        </div>
      )}

      {status === 'ready' && reels.length > 0 && (
        <div ref={scroller} className="no-scrollbar h-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain" aria-label="Reels" tabIndex={-1}>
          {reels.map((post, index) => (
            <ReelItem
              key={post.id}
              post={post}
              index={index}
              active={index === active}
              near={Math.abs(index - active) <= 1}
              muted={muted}
              viewerId={viewerId}
              followStatus={following.get(post.author.id) ?? 'none'}
              playToggle={index === active ? playToggle : 0}
              onMutedChange={onMutedChange}
              onShape={onShape}
              onChange={replace}
              onFollowChange={onFollowChange}
              onComments={setCommentsFor}
              onShare={setShareFor}
            />
          ))}
          {loadingMore && (
            <div className="flex h-24 items-center justify-center" role="status">
              <Icon name="progress_activity" className="animate-spin text-[26px]" />
              <span className="sr-only">Loading more reels…</span>
            </div>
          )}
        </div>
      )}

      {/* Up / down buttons on computers */}
      {status === 'ready' && reels.length > 1 && (
        <div className="absolute right-lg top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-sm lg:flex">
          <button type="button" onClick={() => go(Math.max(active - 1, 0))} disabled={active === 0} aria-label="Previous reel" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30">
            <Icon name="expand_less" className="text-[24px]" />
          </button>
          <button type="button" onClick={() => go(Math.min(active + 1, reels.length - 1))} disabled={active >= reels.length - 1} aria-label="Next reel" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30">
            <Icon name="expand_more" className="text-[24px]" />
          </button>
        </div>
      )}

      <ReelCommentsSheet
        post={commentsFor}
        onClose={() => setCommentsFor(null)}
        onCountChange={(delta) => {
          if (!commentsFor) return;
          const next = { ...commentsFor, commentCount: Math.max(0, commentsFor.commentCount + delta) };
          setCommentsFor(next);
          replace(next);
        }}
      />
      <ReelShareSheet post={shareFor} onClose={() => setShareFor(null)} />
    </div>
  );
}

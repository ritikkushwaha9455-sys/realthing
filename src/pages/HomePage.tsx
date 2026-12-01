import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PostGrid } from '../components/posts/PostGrid';
import { StartPostBar } from '../components/posts/StartPostBar';
import { SuggestedFollows } from '../components/posts/SuggestedFollows';
import { Icon } from '../components/ui/Icon';
import { SafeImage } from '../components/ui/SafeImage';
import { StatusCard } from '../components/ui/StatusCard';
import { BRAND_IMAGES } from '../content/brand';
import { useAuth } from '../context/AuthContext';
import { useComposer } from '../context/ComposerContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { usePageMeta } from '../hooks/usePageMeta';
import { usePostList } from '../hooks/usePostList';
import { FEED_FILTERS, parseFeedFilter } from '../lib/feed-filters';
import { pluralize } from '../lib/format';
import { countNewPosts, fetchFeed } from '../services/posts';

export function HomePage() {
  usePageMeta('realfeed. · Less perfect. More personal.');
  const { user, settings, loading: authLoading } = useAuth();
  const { openComposer, onPostCreated } = useComposer();
  const [params] = useSearchParams();
  const filter = parseFeedFilter(params.get('tab'));
  const query = useDebouncedValue((params.get('q') ?? '').trim(), 300);
  // Newest first unless the person switched "Chronological feed" off in Settings.
  const order = settings && !settings.chronologicalFeed ? 'ranked' : 'latest';
  const viewerId = user?.id ?? null;
  const needsLogin = filter === 'following' && !viewerId;

  const load = useCallback(
    (offset: number) => fetchFeed({ filter, order, query, offset }, viewerId),
    [filter, order, query, viewerId],
  );
  const feed = usePostList(authLoading || needsLogin ? null : load);

  useEffect(() => onPostCreated((post) => {
    if (filter === 'all' || filter === 'following' || filter === post.type || (filter === 'thought' && post.type === 'poll')) {
      feed.prependPost(post);
    }
  }), [onPostCreated, feed.prependPost, filter]);

  const count = feed.posts.length;

  // "↑ New posts": check for newer posts every 45 seconds and when the tab comes back into view.
  const [newCount, setNewCount] = useState(0);
  const newestAt = useMemo(
    () => feed.posts.reduce<string | null>((latest, post) => (!latest || post.createdAt > latest ? post.createdAt : latest), null),
    [feed.posts],
  );
  useEffect(() => {
    setNewCount(0);
    if (feed.status !== 'ready' || query || needsLogin) return;
    const since = newestAt ?? new Date(0).toISOString();
    let active = true;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      countNewPosts(filter, since)
        .then((n) => active && setNewCount(n))
        .catch(() => undefined);
    };
    const timer = window.setInterval(check, 45_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [feed.status, newestAt, filter, query, needsLogin]);

  function showNewPosts() {
    setNewCount(0);
    feed.reload();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-lg">
      {newCount > 0 && (
        <div className="pointer-events-none sticky top-20 z-20 -mb-lg flex justify-center">
          <button type="button" onClick={showNewPosts} className="btn-primary pointer-events-auto px-md py-2 shadow-md">
            <Icon name="arrow_upward" className="text-[18px]" />
            {newCount === 1 ? '1 new post' : `${newCount >= 20 ? '20+' : newCount} new posts`}
          </button>
        </div>
      )}

      {user ? (
        <>
          <h1 className="sr-only">Home feed</h1>
          <StartPostBar />
        </>
      ) : (
      <section aria-label="Featured banner" className="relative overflow-hidden rounded-xl bg-brand-pink p-lg text-on-brand-pink md:p-xl">
        <div className="grid grid-cols-1 items-center gap-lg md:grid-cols-12">
          <div className="flex flex-col items-start gap-md md:col-span-8">
            <p className="font-label text-label-md uppercase text-accent">The internet, but make it you.</p>
            <h1 className="text-balance font-display text-display-lg-mobile md:text-display-lg">
              A little chaotic.
              <br />A lot more <span className="text-accent">real.</span>
            </h1>
            <p className="max-w-md text-pretty font-body text-body-md text-on-brand-pink-muted">
              Fresh perspectives, camera-roll favorites, and thoughts worth sharing. Find your kind of energy.
            </p>
            <button type="button" onClick={openComposer} className="btn-primary">
              Put yourself out there
              <Icon name="arrow_forward" className="text-[18px]" />
            </button>
          </div>
          <div className="relative hidden items-center justify-center md:col-span-4 md:flex">
            <div className="relative max-w-48 rotate-3 rounded-md border border-outline-variant bg-surface p-2 shadow-md">
              <SafeImage src={BRAND_IMAGES.cafeTable.src}
            fallbackSrc={BRAND_IMAGES.cafeTable.fallback} alt="Candid sunlit cafe table" decoding="async" className="h-44 w-full rounded-sm object-cover" />
            </div>
            <span className="absolute -bottom-3 right-0 -rotate-6 rounded-full border border-primary bg-brand-lime px-3.5 py-1.5 font-label text-label-md text-on-brand-lime shadow-sm">
              unfiltered &amp; here for it.
            </span>
          </div>
        </div>
      </section>
      )}

      <SuggestedFollows />

      <div className="flex flex-wrap items-center justify-between gap-md pt-xs">
        <nav aria-label="Feed filters" className="no-scrollbar -mx-md flex min-w-0 max-w-[calc(100%+2rem)] items-center gap-xs overflow-x-auto whitespace-nowrap px-md sm:mx-0 sm:max-w-full sm:flex-wrap sm:px-0">
          {FEED_FILTERS.map((item) => {
            const next = new URLSearchParams(params);
            if (item.value === 'all') next.delete('tab');
            else next.set('tab', item.value);
            const search = next.toString();
            return (
              <Link
                key={item.value}
                to={search ? `/?${search}` : '/'}
                replace
                aria-current={filter === item.value ? 'page' : undefined}
                className="tab-pill"
              >
                {item.tabLabel}
              </Link>
            );
          })}
        </nav>
        {feed.status === 'ready' && (
          <p aria-live="polite" className="font-body text-body-sm tabular-nums text-on-surface-variant">
            {count} little {pluralize(count, 'piece', 'pieces')} of life{feed.hasMore ? ' so far' : ''}
          </p>
        )}
      </div>

      {needsLogin ? (
        <StatusCard
          icon="group"
          title="See moments from your people."
          text="Log in to see posts from people you follow."
          action={
            <Link to="/login?next=%2F%3Ftab%3Dfollowing" className="btn-primary py-2.5">
              Log in
            </Link>
          }
        />
      ) : (
        <PostGrid
          label="Feed posts"
          posts={feed.posts}
          status={feed.status}
          hasMore={feed.hasMore}
          loadingMore={feed.loadingMore}
          onLoadMore={feed.loadMore}
          onRetry={feed.reload}
          onChange={feed.replacePost}
          onDeleted={feed.removePost}
          empty={
            query ? (
              <StatusCard icon="search_off" title="No posts match that." text="Try another word, or clear the search." />
            ) : filter === 'following' ? (
              <StatusCard icon="group" title="Nothing from your people yet." text="Follow a few accounts and their moments will show up here." />
            ) : (
              <StatusCard
                icon="eco"
                title="Nothing here yet."
                text="Be the first to share a real moment."
                action={
                  <button type="button" onClick={openComposer} className="btn-primary py-2.5">
                    Create a post
                  </button>
                }
              />
            )
          }
        />
      )}
    </div>
  );
}

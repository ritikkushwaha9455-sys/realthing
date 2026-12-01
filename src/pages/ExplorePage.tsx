import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PostGrid } from '../components/posts/PostGrid';
import { Avatar } from '../components/ui/Avatar';
import { VerifiedBadge } from '../components/ui/VerifiedBadge';
import { Icon } from '../components/ui/Icon';
import { LoadingCard, StatusCard } from '../components/ui/StatusCard';
import { useAuth } from '../context/AuthContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { usePageMeta } from '../hooks/usePageMeta';
import { usePostList } from '../hooks/usePostList';
import { fetchFeed } from '../services/posts';
import { fetchSuggestions, searchProfiles } from '../services/profiles';
import { fetchFollowingIds } from '../services/social';
import type { Post, ProfileSummary } from '../types/models';

type Tab = 'people' | 'posts';

function PeopleList({ people, empty }: { people: ProfileSummary[]; empty: string }) {
  if (people.length === 0) return <p className="px-md py-lg text-center font-body text-body-md text-on-surface-variant">{empty}</p>;
  return (
    <ul className="divide-y divide-outline-variant">
      {people.map((person) => (
        <li key={person.id}>
          <Link to={`/u/${person.handle}`} className="flex items-center gap-sm px-md py-3 transition-colors duration-state-change hover:bg-surface-secondary">
            <Avatar name={person.displayName} url={person.avatarUrl} className="h-11 w-11" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1 font-label text-label-lg text-on-surface">
                        <span className="truncate">{person.displayName}</span>
                      </span>
              <span className="flex items-center gap-1 font-body text-body-sm text-on-surface-variant">
                <span className="truncate">@{person.handle}</span>
                {person.isVerified && <VerifiedBadge />}
              </span>
            </span>
            <Icon name="chevron_right" className="text-[20px] text-on-surface-variant" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Square photo/reel tiles, Instagram-explore style. */
function MediaGrid({ posts }: { posts: Post[] }) {
  const media = posts.filter((post) => (post.type === 'photo' || post.type === 'reel') && post.mediaUrl);
  if (media.length === 0) return <p className="px-md py-lg text-center font-body text-body-md text-on-surface-variant">No photos or reels yet.</p>;
  return (
    <ul className="grid grid-cols-3 gap-0.5">
      {media.map((post) => (
        <li key={post.id} className="relative aspect-square overflow-hidden bg-surface-secondary">
          <Link to={`/post/${post.id}`} aria-label={`${post.type === 'reel' ? 'Reel' : 'Photo'} by ${post.author.displayName}`} className="block h-full w-full">
            {post.type === 'photo' ? (
              <img src={post.mediaUrl!} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-opacity duration-state-change hover:opacity-90" />
            ) : (
              <>
                <video src={`${post.mediaUrl}#t=0.1`} muted playsInline preload="metadata" className="h-full w-full bg-black object-cover" />
                <Icon name="movie" className="absolute right-2 top-2 text-[18px] text-white drop-shadow" />
              </>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ExplorePage() {
  usePageMeta('Explore · realfeed.', 'Find people, photos, reels and thoughts on realfeed.');
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [input, setInput] = useState(params.get('q') ?? '');
  const query = useDebouncedValue(input.trim(), 300);
  const [tab, setTab] = useState<Tab>('people');
  const [people, setPeople] = useState<ProfileSummary[]>([]);
  const [peopleStatus, setPeopleStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const viewerId = user?.id ?? null;

  useEffect(() => {
    setParams(query ? { q: query } : {}, { replace: true });
  }, [query, setParams]);

  // People: search results, or suggestions when the box is empty.
  useEffect(() => {
    let active = true;
    setPeopleStatus('loading');
    (async () => {
      if (query) return searchProfiles(query);
      const following = viewerId ? await fetchFollowingIds(viewerId) : new Map();
      return fetchSuggestions(viewerId ? [viewerId, ...following.keys()] : [], 8);
    })()
      .then((list) => {
        if (!active) return;
        setPeople(list);
        setPeopleStatus('ready');
      })
      .catch(() => active && setPeopleStatus('error'));
    return () => {
      active = false;
    };
  }, [query, viewerId]);

  const loadPosts = useCallback(
    (offset: number) => fetchFeed({ filter: 'all', order: 'latest', query, offset }, viewerId),
    [query, viewerId],
  );
  const posts = usePostList(loadPosts);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-md">
      <h1 className="sr-only">Explore</h1>
      <form role="search" onSubmit={(event) => event.preventDefault()} className="relative flex items-center">
        <label htmlFor="explore-search" className="sr-only">
          Search people and posts
        </label>
        <Icon name="search" className="input-icon" />
        <input
          id="explore-search"
          type="search"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Search people and posts"
          autoComplete="off"
          className="input rounded-full bg-surface-secondary py-2.5 pl-10 focus:bg-surface"
        />
      </form>

      {query ? (
        <>
          <div role="group" aria-label="Search results" className="flex gap-xs">
            <button type="button" aria-pressed={tab === 'people'} onClick={() => setTab('people')} className="tab-pill">
              People
            </button>
            <button type="button" aria-pressed={tab === 'posts'} onClick={() => setTab('posts')} className="tab-pill">
              Posts
            </button>
          </div>
          {tab === 'people' ? (
            <section aria-label="People" className="card overflow-hidden">
              {peopleStatus === 'loading' ? (
                <LoadingCard label="Searching…" />
              ) : peopleStatus === 'error' ? (
                <StatusCard icon="cloud_off" title="Search didn’t work." text="Check your connection and try again." />
              ) : (
                <PeopleList people={people} empty={`No one matches “${query}”.`} />
              )}
            </section>
          ) : (
            <PostGrid
              label="Matching posts"
              posts={posts.posts}
              status={posts.status}
              hasMore={posts.hasMore}
              loadingMore={posts.loadingMore}
              onLoadMore={posts.loadMore}
              onRetry={posts.reload}
              onChange={posts.replacePost}
              onDeleted={posts.removePost}
              empty={<StatusCard icon="search_off" title="No posts match that." text="Try another word." />}
            />
          )}
        </>
      ) : (
        <>
          <section aria-labelledby="suggested-heading" className="card overflow-hidden">
            <h2 id="suggested-heading" className="border-b border-outline-variant px-md py-3 font-title text-title-md text-on-surface">
              Suggested for you
            </h2>
            {peopleStatus === 'loading' ? (
              <p className="px-md py-lg text-center font-body text-body-md text-on-surface-variant">Loading…</p>
            ) : (
              <PeopleList people={people} empty="You’re following everyone. Nice." />
            )}
          </section>
          <section aria-labelledby="media-heading" className="card overflow-hidden">
            <h2 id="media-heading" className="border-b border-outline-variant px-md py-3 font-title text-title-md text-on-surface">
              Photos &amp; reels
            </h2>
            {posts.status === 'ready' ? <MediaGrid posts={posts.posts} /> : <p className="px-md py-lg text-center font-body text-body-md text-on-surface-variant">Loading…</p>}
          </section>
        </>
      )}
    </div>
  );
}

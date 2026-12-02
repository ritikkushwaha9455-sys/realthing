import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { fetchStoryRings, type StoryRing } from '../../services/stories';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { lazyPage } from '../../lib/lazyPage';

// The camera/editor and the viewer are big; they download the first time someone opens them.
const StoryEditor = lazyPage(() => import('./StoryEditor'), 'StoryEditor');
const StoryViewer = lazyPage(() => import('./StoryViewer'), 'StoryViewer');

type Ring = 'new' | 'seen' | 'none';

/** 58px photo, a 2.5px ring and a 2.5px gap: green = new story, grey = seen, nothing = no story. */
function StoryAvatar({ name, url, ring }: { name: string; url: string | null; ring: Ring }) {
  return (
    <span
      data-ring={ring}
      className={`block rounded-full ${ring === 'new' ? 'bg-[#16A34A] p-[2.5px]' : ring === 'seen' ? 'bg-[#D1D5DB] p-[1.5px] dark:bg-[#4B5563]' : 'p-[2.5px]'}`}
    >
      <span className={`block rounded-full bg-surface ${ring === 'seen' ? 'p-[3.5px]' : 'p-[2.5px]'}`}>
        <Avatar name={name} url={url} className="h-[58px] w-[58px]" textClassName="text-title-md" />
      </span>
    </span>
  );
}

/** The row of story circles at the top of Home: you first, then new stories, then ones you've seen. */
export function StoriesBar() {
  const { user, profile } = useAuth();
  const [rings, setRings] = useState<StoryRing[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState<{ rings: StoryRing[]; index: number } | null>(null);

  const load = useCallback(() => {
    if (!user) return;
    fetchStoryRings()
      .then((found) => {
        setRings(found);
        setUnavailable(false);
      })
      .catch(() => setUnavailable(true));
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const mine = rings?.find((ring) => ring.authorId === user?.id) ?? null;
  // New stories first, then seen ones; newest first inside each group. (Only people you may see are returned.)
  const others = useMemo(
    () =>
      (rings ?? [])
        .filter((ring) => ring.authorId !== user?.id)
        .sort((a, b) => Number(b.hasUnseen) - Number(a.hasUnseen) || b.latestAt.localeCompare(a.latestAt)),
    [rings, user?.id],
  );

  if (!user || !profile || unavailable) return null;

  const item = 'flex w-[72px] shrink-0 snap-start flex-col items-center gap-1.5';
  const label = 'w-full truncate text-center font-body text-[12px] leading-4';

  return (
    <section aria-label="Stories" className="-mx-md border-b border-outline-variant pb-sm sm:mx-0 sm:border-b-0 sm:pb-0">
      <ul className="no-scrollbar flex snap-x gap-3 overflow-x-auto px-md py-1 sm:px-0" aria-busy={rings === null}>
        <li className={item}>
          <div className="relative">
            <button
              type="button"
              onClick={() => (mine ? setViewing({ rings: [mine, ...others], index: 0 }) : setCreating(true))}
              aria-label={mine ? 'View your story' : 'Add to your story'}
              className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <StoryAvatar name={profile.displayName} url={profile.avatarUrl} ring={mine ? 'new' : 'none'} />
            </button>
            <button
              type="button"
              onClick={() => setCreating(true)}
              aria-label="Add to your story"
              className="tap-target absolute bottom-0 right-0 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-surface bg-[#0284C7] text-[14px] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Icon name="add" strokeWidth={3} />
            </button>
          </div>
          <span className={`${label} text-on-surface-variant`}>Your story</span>
        </li>

        {rings === null &&
          [0, 1, 2, 3, 4].map((key) => (
            <li key={key} className={item} aria-hidden="true">
              <span className="block h-[68px] w-[68px] animate-pulse rounded-full bg-surface-secondary" />
              <span className="block h-3 w-12 animate-pulse rounded bg-surface-secondary" />
            </li>
          ))}

        {others.map((ring, index) => (
          <li key={ring.authorId} className={item}>
            <button
              type="button"
              onClick={() => setViewing({ rings: others, index })}
              aria-label={`${ring.handle}’s story${ring.hasUnseen ? ', new' : ''}`}
              className="block rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <StoryAvatar name={ring.displayName} url={ring.avatarUrl} ring={ring.hasUnseen ? 'new' : 'seen'} />
            </button>
            <UserName
              user={ring}
              className={`${label} justify-center ${ring.hasUnseen ? 'text-on-surface' : 'text-on-surface-variant'}`}
              badgeClassName="h-[12px] w-[12px]"
            />
          </li>
        ))}

        {rings !== null && others.length === 0 && (
          <li className="flex shrink-0 items-center self-center pb-5 pl-1 font-body text-[12px] leading-4 text-on-surface-variant">
            Stories from people you follow
            <br />
            show up here for 24 hours.
          </li>
        )}
      </ul>

      <Suspense fallback={null}>
      {creating && <StoryEditor open onClose={() => setCreating(false)} onPublished={load} />}
      {viewing && (
        <StoryViewer
          rings={viewing.rings}
          startIndex={viewing.index}
          onClose={() => {
            setViewing(null);
            load();
          }}
          onSeen={(authorId) => setRings((current) => current && current.map((ring) => (ring.authorId === authorId ? { ...ring, hasUnseen: false } : ring)))}
          onEmpty={() => load()}
        />
      )}
      </Suspense>
    </section>
  );
}

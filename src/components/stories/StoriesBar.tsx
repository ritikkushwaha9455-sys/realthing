import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { fetchStoryRings, type StoryRing } from '../../services/stories';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { StoryEditor } from './StoryEditor';
import { StoryViewer } from './StoryViewer';

/** The row of story circles at the top of Home: yours first, then people you follow (unseen first). */
export function StoriesBar() {
  const { user, profile } = useAuth();
  const [rings, setRings] = useState<StoryRing[]>([]);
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

  if (!user || !profile || unavailable) return null;

  const mine = rings.find((ring) => ring.authorId === user.id) ?? null;
  const others = rings.filter((ring) => ring.authorId !== user.id);

  function open(list: StoryRing[], index: number) {
    setViewing({ rings: list, index });
  }

  return (
    <section aria-label="Stories" className="-mx-md md:mx-0">
      <ul className="no-scrollbar flex gap-md overflow-x-auto px-md py-1 md:px-0">
        <li className="flex w-[76px] shrink-0 flex-col items-center gap-1">
          <div className="relative">
            <button
              type="button"
              onClick={() => (mine ? open([mine, ...others], 0) : setCreating(true))}
              aria-label={mine ? 'View your story' : 'Add to your story'}
              className={`rounded-full p-[3px] ${mine ? (mine.hasUnseen ? 'ring-[2.5px] ring-like' : 'ring-1 ring-outline') : ''}`}
            >
              <Avatar name={profile.displayName} url={profile.avatarUrl} className="h-16 w-16" textClassName="text-title-md" />
            </button>
            <button
              type="button"
              onClick={() => setCreating(true)}
              aria-label="Add to your story"
              className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface bg-primary text-[14px] text-on-primary"
            >
              <Icon name="add" />
            </button>
          </div>
          <span className="w-full truncate text-center font-body text-[12px] text-on-surface-variant">Your story</span>
        </li>

        {others.map((ring, index) => (
          <li key={ring.authorId} className="flex w-[76px] shrink-0 flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => open(others, index)}
              aria-label={`${ring.handle}’s story${ring.hasUnseen ? ', new' : ''}`}
              className={`rounded-full p-[3px] ${ring.hasUnseen ? 'ring-[2.5px] ring-like' : 'ring-1 ring-outline'}`}
            >
              <Avatar name={ring.displayName} url={ring.avatarUrl} className="h-16 w-16" textClassName="text-title-md" />
            </button>
            <UserName user={ring} className="justify-center font-body text-[12px] text-on-surface" badgeClassName="h-[13px] w-[13px]" />
          </li>
        ))}
      </ul>

      <StoryEditor open={creating} onClose={() => setCreating(false)} onPublished={load} />
      {viewing && (
        <StoryViewer
          rings={viewing.rings}
          startIndex={viewing.index}
          onClose={() => {
            setViewing(null);
            load();
          }}
          onSeen={(authorId) => setRings((current) => current.map((ring) => (ring.authorId === authorId ? { ...ring, hasUnseen: false } : ring)))}
          onEmpty={() => load()}
        />
      )}
    </section>
  );
}

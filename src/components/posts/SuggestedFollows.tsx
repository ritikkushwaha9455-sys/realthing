import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useRequireUser } from '../../hooks/useRequireUser';
import { errorMessage } from '../../lib/errors';
import { fetchSuggestions } from '../../services/profiles';
import { fetchFollowingIds, follow, unfollow } from '../../services/social';
import type { FollowStatus, ProfileSummary } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';

/** "Your next good follow ↗" chips from the Stitch home feed. */
export function SuggestedFollows() {
  const { user } = useAuth();
  const { toast } = useToast();
  const requireUser = useRequireUser();
  const [people, setPeople] = useState<ProfileSummary[]>([]);
  const [statuses, setStatuses] = useState<Record<string, FollowStatus>>({});
  const userId = user?.id ?? null;

  useEffect(() => {
    let active = true;
    (async () => {
      const following = userId ? await fetchFollowingIds(userId) : new Map<string, FollowStatus>();
      const exclude = userId ? [userId, ...following.keys()] : [];
      const suggestions = await fetchSuggestions(exclude, 3);
      if (active) {
        setPeople(suggestions);
        setStatuses({});
      }
    })().catch((error) => console.error('Could not load suggestions', error));
    return () => {
      active = false;
    };
  }, [userId]);

  async function toggle(person: ProfileSummary) {
    const viewerId = requireUser();
    if (!viewerId) return;
    const current = statuses[person.id] ?? 'none';
    try {
      if (current === 'none') {
        const next = await follow(viewerId, person.id);
        setStatuses((s) => ({ ...s, [person.id]: next }));
        if (next === 'pending') toast(`Follow request sent to ${person.displayName}`);
      } else {
        await unfollow(viewerId, person.id);
        setStatuses((s) => ({ ...s, [person.id]: 'none' }));
      }
    } catch (error) {
      toast(errorMessage(error, 'That didn’t work. Try again.'));
    }
  }

  if (people.length === 0) return null;

  return (
    <section aria-label="Suggested people to follow" className="flex flex-wrap items-center gap-sm">
      <p className="mr-sm whitespace-nowrap font-label text-label-md text-on-surface-variant">Suggested for you</p>
      {people.map((person) => {
        const status = statuses[person.id] ?? 'none';
        return (
          <div
            key={person.id}
            className={`inline-flex items-center gap-sm rounded-full border border-outline-variant py-1.5 pl-1.5 pr-1.5 transition-colors duration-state-change hover:border-outline ${
              status === 'none' ? 'bg-surface' : 'bg-surface-secondary'
            }`}
          >
            <Link to={`/u/${person.handle}`} className="inline-flex items-center gap-sm rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Avatar name={person.displayName} url={person.avatarUrl} className="h-7 w-7" />
              <UserName user={person} className="max-w-[9rem] font-label text-label-lg text-on-surface" badgeClassName="h-[15px] w-[15px]" />
            </Link>
            <button
              type="button"
              onClick={() => toggle(person)}
              aria-pressed={status !== 'none'}
              aria-label={status === 'none' ? `Follow ${person.displayName}` : `Stop following ${person.displayName}`}
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Icon name={status === 'none' ? 'add' : status === 'pending' ? 'schedule' : 'check'} className="text-[16px]" />
            </button>
          </div>
        );
      })}
    </section>
  );
}

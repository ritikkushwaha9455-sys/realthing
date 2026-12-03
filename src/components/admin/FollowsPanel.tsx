import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { ADMIN_PAGE_SIZE, deleteFollowAsAdmin, exactTime, fetchAdminFollows, type AdminFollow } from '../../services/admin';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { PanelError, Skeleton } from './charts';
import { Pager } from './Pager';
import { useAdminQuery } from './useAdminQuery';

/** Every follow and follow request on Realfeed, newest first. Admins can remove any of them. */
export function FollowsPanel({ refreshKey }: { refreshKey: number }) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 300);
  const [page, setPage] = useState(0);
  const [removing, setRemoving] = useState<AdminFollow | null>(null);

  useEffect(() => setPage(0), [term]);
  const list = useAdminQuery(() => fetchAdminFollows({ search: term, offset: page * ADMIN_PAGE_SIZE }), [term, page, refreshKey]);
  const follows = list.data?.follows ?? [];
  const total = list.data?.total ?? 0;

  async function remove() {
    if (!removing) return;
    try {
      await deleteFollowAsAdmin(removing);
      toast(`@${removing.follower.handle} no longer follows @${removing.following.handle}`);
      setRemoving(null);
      list.reload();
    } catch (problem) {
      toast(errorMessage(problem, 'It could not be removed. Try again.'));
    }
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="card p-md">
        <div className="relative">
          <label htmlFor="follows-search" className="sr-only">Search follows</label>
          <Icon name="search" className="input-icon" />
          <input id="follows-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or @username (either person)" className="input pl-10" />
        </div>
      </div>

      {list.error && <PanelError message={list.error} onRetry={list.reload} />}

      <section aria-label="Follows" className="card overflow-hidden">
        <div className="border-b border-outline-variant px-md py-sm font-body text-body-sm text-on-surface-variant">
          {list.loading && !list.data ? 'Loading…' : `${formatCount(total)} ${total === 1 ? 'follow' : 'follows'}`}
        </div>
        {list.loading && !list.data ? (
          <div className="flex flex-col gap-sm p-md">{[0, 1, 2, 3].map((k) => <Skeleton key={k} className="h-12 w-full" />)}</div>
        ) : follows.length === 0 ? (
          <p className="p-lg text-center font-body text-body-md text-on-surface-variant">No follows found.</p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {follows.map((follow) => (
              <li key={`${follow.follower.id}-${follow.following.id}`} className="flex flex-col gap-sm p-md sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-sm">
                  <Link to={`/u/${follow.follower.handle}`} className="flex min-w-0 items-center gap-xs hover:underline">
                    <Avatar name={follow.follower.displayName} url={follow.follower.avatarUrl} className="h-7 w-7" textClassName="text-label-sm" />
                    <UserName user={follow.follower} className="font-label text-label-lg text-on-surface" />
                  </Link>
                  <span className="inline-flex items-center gap-1 font-body text-body-sm text-on-surface-variant">
                    <Icon name="arrow_forward" className="text-[14px]" />
                    {follow.status === 'pending' ? 'requested' : 'follows'}
                  </span>
                  <Link to={`/u/${follow.following.handle}`} className="flex min-w-0 items-center gap-xs hover:underline">
                    <Avatar name={follow.following.displayName} url={follow.following.avatarUrl} className="h-7 w-7" textClassName="text-label-sm" />
                    <UserName user={follow.following} className="font-label text-label-lg text-on-surface" />
                  </Link>
                  <span className="font-body text-body-sm text-on-surface-variant" title={exactTime(follow.createdAt)}>· {timeAgo(follow.createdAt)}</span>
                </div>
                <button type="button" onClick={() => setRemoving(follow)} className="pill-outline min-h-[36px] self-end px-2.5 py-1.5 text-label-sm text-error sm:self-auto">
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        <Pager page={page} total={total} onPage={setPage} />
      </section>

      <ConfirmDialog
        open={Boolean(removing)}
        title="Remove this follow?"
        message={removing ? `@${removing.follower.handle} will stop following @${removing.following.handle}. They can follow again later.` : ''}
        confirmLabel="Remove"
        danger
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

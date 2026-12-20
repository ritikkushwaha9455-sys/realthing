import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { ADMIN_PAGE_SIZE, deleteNotificationAsAdmin, exactTime, fetchAdminNotifications, type AdminNotification } from '../../services/admin';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { PanelError, Skeleton } from './charts';
import { Pager } from './Pager';
import { useAdminQuery } from './useAdminQuery';

const KIND_TEXT: Record<string, string> = {
  like: 'liked a post of',
  comment: 'replied to',
  follow: 'followed',
  follow_request: 'asked to follow',
  follow_accept: 'accepted the request of',
  scheduled: 'had a scheduled post go live for',
};

/** Every notification sent on Realfeed, newest first. Admins can delete any of them. */
export function NotificationsAdminPanel({ refreshKey }: { refreshKey: number }) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 300);
  const [page, setPage] = useState(0);
  const [removing, setRemoving] = useState<AdminNotification | null>(null);

  useEffect(() => setPage(0), [term]);
  const list = useAdminQuery(() => fetchAdminNotifications({ search: term, offset: page * ADMIN_PAGE_SIZE }), [term, page, refreshKey]);
  const items = list.data?.notifications ?? [];
  const total = list.data?.total ?? 0;

  async function remove() {
    if (!removing) return;
    try {
      await deleteNotificationAsAdmin(removing.id);
      toast('Notification deleted');
      setRemoving(null);
      list.reload();
    } catch (problem) {
      toast(errorMessage(problem, 'It could not be deleted. Try again.'));
    }
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="card p-md">
        <div className="relative">
          <label htmlFor="notifications-search" className="sr-only">Search notifications</label>
          <Icon name="search" className="input-icon" />
          <input id="notifications-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, @username or text" className="input pl-10" />
        </div>
      </div>

      {list.error && <PanelError message={list.error} onRetry={list.reload} />}

      <section aria-label="Notifications" className="card overflow-hidden">
        <div className="border-b border-outline-variant px-md py-sm font-body text-body-sm text-on-surface-variant">
          {list.loading && !list.data ? 'Loading…' : `${formatCount(total)} ${total === 1 ? 'notification' : 'notifications'}`}
        </div>
        {list.loading && !list.data ? (
          <div className="flex flex-col gap-sm p-md">{[0, 1, 2, 3].map((k) => <Skeleton key={k} className="h-12 w-full" />)}</div>
        ) : items.length === 0 ? (
          <p className="p-lg text-center font-body text-body-md text-on-surface-variant">No notifications found.</p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {items.map((item) => (
              <li key={item.id} className="flex items-start gap-sm p-md">
                <Avatar name={item.actor.displayName} url={item.actor.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-xs font-body text-body-md text-on-surface">
                    <Link to={`/u/${item.actor.handle}`} className="hover:underline"><UserName user={item.actor} className="font-label" /></Link>
                    <span className="text-on-surface-variant">{KIND_TEXT[item.kind] ?? item.kind}</span>
                    <Link to={`/u/${item.recipient.handle}`} className="hover:underline"><UserName user={item.recipient} className="font-label" /></Link>
                  </p>
                  {item.excerpt && <p className="line-clamp-2 break-words font-body text-body-sm text-on-surface-variant">“{item.excerpt}”</p>}
                  <p className="font-body text-body-sm text-on-surface-variant" title={exactTime(item.createdAt)}>
                    {timeAgo(item.createdAt)} · {item.isRead ? 'seen' : 'not seen yet'}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-xs sm:flex-row">
                  {item.postId && <Link to={`/post/${item.postId}`} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">Open</Link>}
                  <button type="button" onClick={() => setRemoving(item)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm text-error">
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pager page={page} total={total} onPage={setPage} />
      </section>

      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete this notification?"
        message="It disappears from the person’s Activity. Nothing else changes."
        confirmLabel="Delete"
        danger
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

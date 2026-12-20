import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '../components/ui/Avatar';
import { Icon } from '../components/ui/Icon';
import { LoadingCard, StatusCard } from '../components/ui/StatusCard';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { errorMessage } from '../lib/errors';
import { timeAgo } from '../lib/format';
import { fetchNotifications, markAllRead } from '../services/notifications';
import { fetchFollowRequests, respondToRequest } from '../services/social';
import type { AppNotification, FollowRequest, PostType } from '../types/models';
import { UserName } from '../components/ui/UserName';

const NOUN: Record<PostType, string> = { thought: 'thought', photo: 'photo', reel: 'reel', song: 'song', poll: 'poll' };
const ICON: Record<AppNotification['kind'], string> = {
  like: 'favorite',
  comment: 'chat_bubble_outline',
  follow: 'person_add',
  follow_request: 'person_add',
  follow_accept: 'how_to_reg',
  scheduled: 'schedule',
};

function describe(item: AppNotification): string {
  const noun = item.post ? NOUN[item.post.type] : 'post';
  switch (item.kind) {
    case 'like':
      return `liked your ${noun}.`;
    case 'comment':
      return item.excerpt ? `replied: “${item.excerpt}”` : `replied to your ${noun}.`;
    case 'follow_accept':
      return 'accepted your follow request.';
    case 'scheduled':
      return `— your scheduled ${item.post ? NOUN[item.post.type] : item.excerpt === 'story' ? 'story' : 'post'} is now live.`;
    default:
      return 'started following you.';
  }
}

export function NotificationsPage() {
  usePageMeta('Activity · realfeed.', 'Likes, replies, follows and follow requests.');
  const { user } = useAuth();
  const { clearUnread, refreshUnread } = useNotifications();
  const { toast } = useToast();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [requests, setRequests] = useState<FollowRequest[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [responding, setResponding] = useState<string | null>(null);
  const userId = user?.id ?? null;

  const load = useCallback(async () => {
    if (!userId) return;
    setStatus('loading');
    try {
      const [nextItems, nextRequests] = await Promise.all([fetchNotifications(), fetchFollowRequests(userId)]);
      setItems(nextItems);
      setRequests(nextRequests);
      setStatus('ready');
      // Opening Activity counts as reading it; the unread dots stay for this visit.
      await markAllRead(userId);
      clearUnread();
    } catch (error) {
      console.error('Could not load activity', error);
      setStatus('error');
    }
  }, [userId, clearUnread]);

  useEffect(() => {
    void load();
  }, [load]);

  async function respond(request: FollowRequest, approve: boolean) {
    if (!userId) return;
    setResponding(request.follower.id);
    try {
      await respondToRequest(userId, request.follower.id, approve);
      setRequests((list) => list.filter((item) => item.follower.id !== request.follower.id));
      toast(approve ? `${request.follower.displayName} can now see your moments` : 'Request declined');
      refreshUnread();
    } catch (error) {
      toast(errorMessage(error, 'That didn’t work. Try again.'));
    } finally {
      setResponding(null);
    }
  }

  return (
    <>
      <section className="flex flex-col gap-xs">
        <p className="font-label text-label-md uppercase text-accent">Activity</p>
        <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">Notifications</h1>
        <p className="font-body text-body-md text-on-surface-variant">Likes, replies and new people in your corner.</p>
      </section>

      {status === 'loading' && <LoadingCard label="Loading activity…" />}
      {status === 'error' && (
        <StatusCard
          icon="cloud_off"
          title="Your activity didn’t load."
          text="Check your connection, then try again."
          action={
            <button type="button" onClick={() => void load()} className="btn-secondary px-md py-2">
              Try again
            </button>
          }
        />
      )}

      {status === 'ready' && requests.length > 0 && (
        <section aria-labelledby="requests-heading" className="card-section">
          <h2 id="requests-heading" className="font-title text-title-lg text-on-surface">
            Follow requests
          </h2>
          <ul className="divide-y divide-outline-variant">
            {requests.map((request) => (
              <li key={request.follower.id} className="flex flex-wrap items-center justify-between gap-md py-md">
                <Link to={`/u/${request.follower.handle}`} className="flex min-w-0 items-center gap-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <Avatar name={request.follower.displayName} url={request.follower.avatarUrl} className="h-10 w-10" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1 font-title text-title-md text-on-surface">
                      <UserName user={request.follower} />
                    </span>
                    <span className="block font-body text-body-sm text-on-surface-variant">
                      {request.follower.displayName} · wants to follow you · {timeAgo(request.createdAt)}
                    </span>
                  </span>
                </Link>
                <div className="flex items-center gap-sm">
                  <button
                    type="button"
                    disabled={responding === request.follower.id}
                    onClick={() => respond(request, false)}
                    className="pill-outline"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={responding === request.follower.id}
                    onClick={() => respond(request, true)}
                    className="btn-primary px-md py-2"
                  >
                    Approve
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {status === 'ready' &&
        (items.length === 0 ? (
          <StatusCard icon="notifications" title="No activity yet." text="When people like your posts, reply or follow you, you’ll see it here." />
        ) : (
          <section aria-labelledby="activity-heading" className="card-section">
            <h2 id="activity-heading" className="font-title text-title-lg text-on-surface">
              Recent
            </h2>
            <ul className="divide-y divide-outline-variant">
              {items.map((item) => {
                const href = item.post && (item.kind === 'like' || item.kind === 'comment' || item.kind === 'scheduled') ? `/post/${item.post.id}` : `/u/${item.actor.handle}`;
                return (
                  <li key={item.id}>
                    <Link
                      to={href}
                      className="-mx-sm flex items-start gap-sm rounded px-sm py-md transition-colors duration-state-change hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="relative shrink-0">
                        <Avatar name={item.actor.displayName} url={item.actor.avatarUrl} className="h-10 w-10" />
                        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-surface bg-brand-lime text-on-brand-lime">
                          <Icon name={ICON[item.kind]} filled={item.kind === 'like'} className="text-[12px]" />
                        </span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-body text-body-md text-on-surface">
                          <strong className="inline-flex align-bottom font-label text-label-lg">
                            <UserName user={item.actor} badgeClassName="h-[15px] w-[15px]" />
                          </strong>{' '}
                          {describe(item)}
                        </span>
                        <span className="block font-body text-body-sm text-on-surface-variant">{timeAgo(item.createdAt)}</span>
                      </span>
                      {!item.readAt && (
                        <>
                          <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-crimson" aria-hidden="true" />
                          <span className="sr-only">New</span>
                        </>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </>
  );
}

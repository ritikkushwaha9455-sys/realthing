import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { formatCount, timeAgo } from '../../lib/format';
import { ADMIN_PAGE_SIZE, exactTime, fetchAdminUsers, type AdminUser } from '../../services/admin';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { LoadingCard, StatusCard } from '../ui/StatusCard';
import { SignInBadges } from './SignInBadges';

function StatusPills({ user }: { user: AdminUser }) {
  const pills: [string, string][] = [];
  if (user.isAdmin) pills.push(['Admin', 'bg-primary text-on-primary']);
  if (!user.emailConfirmed) pills.push(['Unconfirmed', 'bg-surface-secondary text-on-surface-variant']);
  if (user.isPrivate) pills.push(['Private', 'bg-surface-secondary text-on-surface-variant']);
  if (user.deactivated) pills.push(['Paused', 'bg-error/10 text-error']);
  if (pills.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {pills.map(([label, style]) => (
        <span key={label} className={`rounded-full px-2 py-0.5 font-label text-label-sm ${style}`}>
          {label}
        </span>
      ))}
    </span>
  );
}

function When({ iso, empty }: { iso: string | null; empty: string }) {
  if (!iso) return <span className="text-on-surface-variant">{empty}</span>;
  return (
    <span className="flex flex-col">
      <span className="text-on-surface">{timeAgo(iso)}</span>
      <span className="text-on-surface-variant">{exactTime(iso)}</span>
    </span>
  );
}

export function UsersPanel({ refreshKey }: { refreshKey: number }) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [order, setOrder] = useState<'last_login' | 'newest'>('last_login');
  const query = useDebouncedValue(search.trim(), 300);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    fetchAdminUsers({ search: query, order })
      .then((list) => {
        if (!active) return;
        setUsers(list);
        setHasMore(list.length === ADMIN_PAGE_SIZE);
        setStatus('ready');
      })
      .catch((error) => {
        console.error('Could not load members', error);
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [query, order, refreshKey]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const next = await fetchAdminUsers({ search: query, order, offset: users.length });
      setUsers((current) => [...current, ...next]);
      setHasMore(next.length === ADMIN_PAGE_SIZE);
    } catch {
      toast('More members didn’t load. Try again.');
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section aria-label="Members" className="card-section">
      <div className="flex flex-wrap items-center justify-between gap-md">
        <div className="relative flex w-full items-center sm:w-auto sm:min-w-0 sm:max-w-sm sm:flex-1">
          <label htmlFor="admin-user-search" className="sr-only">
            Search members
          </label>
          <Icon name="search" className="input-icon" />
          <input
            id="admin-user-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, @handle or email"
            className="input py-2 pl-10"
          />
        </div>
        <div role="group" aria-label="Sort members" className="flex gap-xs">
          <button type="button" aria-pressed={order === 'last_login'} onClick={() => setOrder('last_login')} className="tab-pill">
            Last login
          </button>
          <button type="button" aria-pressed={order === 'newest'} onClick={() => setOrder('newest')} className="tab-pill">
            Newest
          </button>
        </div>
      </div>

      {status === 'loading' && <LoadingCard label="Loading members…" />}
      {status === 'error' && <StatusCard icon="cloud_off" title="Members didn’t load." text="Check your connection, then press Refresh." />}
      {status === 'ready' && users.length === 0 && (
        <StatusCard icon="person_search" title={query ? 'No one matches that.' : 'No members yet.'} text={query ? 'Try a different name or email.' : 'New sign-ups will show up here.'} />
      )}

      {status === 'ready' && users.length > 0 && (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left font-body text-body-sm">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant">
                  <th scope="col" className="py-sm pr-md font-label text-label-md">Member</th>
                  <th scope="col" className="py-sm pr-md font-label text-label-md">Email</th>
                  <th scope="col" className="py-sm pr-md font-label text-label-md">Signs in with</th>
                  <th scope="col" className="py-sm pr-md font-label text-label-md">Joined</th>
                  <th scope="col" className="py-sm pr-md font-label text-label-md">Last login</th>
                  <th scope="col" className="py-sm text-right font-label text-label-md">Posts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {users.map((user) => (
                  <tr key={user.id} className="align-top">
                    <td className="py-sm pr-md">
                      <Link to={`/u/${user.handle}`} className="flex items-center gap-sm rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                        <Avatar name={user.displayName} url={user.avatarUrl} />
                        <span className="min-w-0">
                          <span className="block font-label text-label-lg text-on-surface">{user.displayName}</span>
                          <span className="block text-on-surface-variant">@{user.handle}</span>
                          <StatusPills user={user} />
                        </span>
                      </Link>
                    </td>
                    <td className="max-w-[16rem] break-words py-sm pr-md text-on-surface">{user.email}</td>
                    <td className="py-sm pr-md"><SignInBadges providers={user.providers} /></td>
                    <td className="py-sm pr-md"><When iso={user.createdAt} empty="—" /></td>
                    <td className="py-sm pr-md"><When iso={user.lastSignInAt} empty="Never" /></td>
                    <td className="py-sm text-right font-label text-label-lg tabular-nums text-on-surface">{formatCount(user.postCount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone / tablet cards */}
          <ul className="flex flex-col divide-y divide-outline-variant lg:hidden">
            {users.map((user) => (
              <li key={user.id} className="flex flex-col gap-sm py-md">
                <Link to={`/u/${user.handle}`} className="flex items-center gap-sm">
                  <Avatar name={user.displayName} url={user.avatarUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-label text-label-lg text-on-surface">{user.displayName}</span>
                    <span className="block truncate font-body text-body-sm text-on-surface-variant">@{user.handle}</span>
                  </span>
                  <SignInBadges providers={user.providers} />
                </Link>
                <p className="break-all font-body text-body-sm text-on-surface">{user.email}</p>
                <dl className="grid grid-cols-3 gap-sm font-body text-body-sm">
                  <div><dt className="text-on-surface-variant">Joined</dt><dd><When iso={user.createdAt} empty="—" /></dd></div>
                  <div><dt className="text-on-surface-variant">Last login</dt><dd><When iso={user.lastSignInAt} empty="Never" /></dd></div>
                  <div><dt className="text-on-surface-variant">Posts</dt><dd className="font-label text-label-lg text-on-surface">{formatCount(user.postCount)}</dd></div>
                </dl>
                <StatusPills user={user} />
              </li>
            ))}
          </ul>

          {hasMore && (
            <div className="flex justify-center">
              <button type="button" onClick={loadMore} disabled={loadingMore} className="btn-secondary">
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { downloadCsv } from '../../lib/csv';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { ADMIN_PAGE_SIZE, deleteAccountAsAdmin, exactTime, fetchAdminUsers, type AdminUser, type UserFilter, type UserOrder } from '../../services/admin';
import { CATEGORY_LABELS, setVerified } from '../../services/verification';
import type { VerifiedCategory } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { UserName } from '../ui/UserName';
import { PanelError, Skeleton } from './charts';
import { SignInBadges } from './SignInBadges';
import { useAdminQuery } from './useAdminQuery';

const FILTERS: [UserFilter, string][] = [
  ['all', 'All'],
  ['verified', 'Verified'],
  ['unverified', 'Not verified'],
  ['admins', 'Admins'],
  ['private', 'Private'],
  ['paused', 'Paused'],
  ['unconfirmed', 'Email not confirmed'],
  ['google', 'Google sign-in'],
  ['email', 'Email sign-in'],
];

const ORDERS: [UserOrder, string][] = [
  ['last_login', 'Last login'],
  ['newest', 'Newest'],
  ['oldest', 'Oldest'],
  ['posts', 'Most posts'],
  ['followers', 'Most followers'],
  ['handle', 'Username A–Z'],
];

function statusOf(user: AdminUser) {
  if (user.deactivated) return 'Paused';
  if (!user.emailConfirmed) return 'Email not confirmed';
  return 'Active';
}

function Pills({ user }: { user: AdminUser }) {
  const pills: [string, string][] = [];
  if (user.isAdmin) pills.push(['Admin', 'bg-primary text-on-primary']);
  pills.push([statusOf(user), user.deactivated ? 'bg-error/10 text-error' : 'bg-surface-secondary text-on-surface-variant']);
  if (user.isPrivate) pills.push(['Private', 'bg-surface-secondary text-on-surface-variant']);
  return (
    <span className="inline-flex flex-wrap gap-1">
      {pills.map(([label, style]) => (
        <span key={label} className={`whitespace-nowrap rounded-full px-2 py-0.5 font-label text-label-sm ${style}`}>
          {label}
        </span>
      ))}
    </span>
  );
}

export function UsersPanel({ refreshKey }: { refreshKey: number }) {
  const { toast } = useToast();
  const { user: me } = useAuth();
  const [deleting, setDeleting] = useState<AdminUser | null>(null);
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const query = useDebouncedValue(search.trim(), 300);
  const [filter, setFilter] = useState<UserFilter>('all');
  const [order, setOrder] = useState<UserOrder>('last_login');
  const [page, setPage] = useState(0);
  const [showEmails, setShowEmails] = useState(false);
  const [tickFor, setTickFor] = useState<AdminUser | null>(null);
  const [category, setCategory] = useState<VerifiedCategory>('creator');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  // The top-bar search sends ?q=… here.
  useEffect(() => {
    const fromUrl = params.get('q');
    if (fromUrl !== null && fromUrl !== search) setSearch(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);
  useEffect(() => setPage(0), [query, filter, order]);

  const list = useAdminQuery(() => fetchAdminUsers({ search: query, order, filter, limit: ADMIN_PAGE_SIZE, offset: page * ADMIN_PAGE_SIZE }), [query, order, filter, page, refreshKey]);
  const users = list.data?.users ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));

  function changeSearch(value: string) {
    setSearch(value);
    setParams(value ? { q: value } : {}, { replace: true });
  }

  async function saveTick() {
    if (!tickFor || busy) return;
    setBusy(true);
    try {
      const giving = !tickFor.isVerified;
      await setVerified(tickFor.id, giving, giving ? category : null, giving ? 'Given from the Users page' : 'Removed from the Users page');
      toast(giving ? `Blue tick given to @${tickFor.handle}` : `Blue tick removed from @${tickFor.handle}`);
      setTickFor(null);
      list.reload();
    } catch (problem) {
      toast(errorMessage(problem, 'That didn’t work. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const canDelete = (user: AdminUser) => !user.isAdmin && user.id !== me?.id;

  async function removeAccount() {
    if (!deleting) return;
    try {
      await deleteAccountAsAdmin(deleting.id);
      toast(`@${deleting.handle} deleted`);
      setDeleting(null);
      list.reload();
    } catch (problem) {
      toast(errorMessage(problem, 'The account could not be deleted. Try again.'));
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const rows: AdminUser[] = [];
      for (let offset = 0; offset < 5000; offset += 200) {
        const chunk = await fetchAdminUsers({ search: query, order, filter, limit: 200, offset });
        rows.push(...chunk.users);
        if (chunk.users.length < 200) break;
      }
      downloadCsv(`realfeed-users-${filter}.csv`, [
        ['Username', 'Display name', 'Joined', 'Last login', 'Verified', 'Status', 'Private', 'Posts', 'Followers', 'Following', 'Sign-in'],
        ...rows.map((u) => [u.handle, u.displayName, u.createdAt.slice(0, 10), u.lastSignInAt?.slice(0, 10) ?? '', u.isVerified ? 'yes' : 'no', statusOf(u), u.isPrivate ? 'yes' : 'no', u.postCount, u.followers, u.following, u.providers.join(' ')]),
      ]);
    } catch (problem) {
      toast(errorMessage(problem, 'Export failed. Try again.'));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="card flex flex-col gap-sm p-md">
        <div className="flex flex-col gap-sm md:flex-row md:items-center">
          <div className="relative flex-1">
            <label htmlFor="users-search" className="sr-only">Search users</label>
            <Icon name="search" className="input-icon" />
            <input id="users-search" type="search" value={search} onChange={(event) => changeSearch(event.target.value)} placeholder="Name, @username or email" className="input pl-10" />
          </div>
          <div className="flex flex-wrap items-center gap-sm">
            <label htmlFor="users-order" className="inline-flex items-center gap-xs font-body text-body-sm text-on-surface-variant">
              <Icon name="sort" className="text-[16px]" />
              Sort
            </label>
            <select id="users-order" value={order} onChange={(event) => setOrder(event.target.value as UserOrder)} className="input w-auto py-2">
              {ORDERS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <button type="button" onClick={exportCsv} disabled={exporting || !total} className="pill-outline">
              <Icon name="download" className="text-[16px]" />
              {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          </div>
        </div>
        <div role="group" aria-label="Filter users" className="flex flex-wrap gap-xs">
          {FILTERS.map(([value, label]) => (
            <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value} className="tab-pill">
              {label}
            </button>
          ))}
        </div>
        <label className="inline-flex items-center gap-xs self-start font-body text-body-sm text-on-surface-variant">
          <input type="checkbox" checked={showEmails} onChange={(event) => setShowEmails(event.target.checked)} />
          Show email addresses
        </label>
      </div>

      {list.error && <PanelError message={list.error} onRetry={list.reload} />}

      <section aria-label="Users" className="card overflow-hidden">
        <div className="flex items-center justify-between gap-sm border-b border-outline-variant px-md py-sm font-body text-body-sm text-on-surface-variant">
          <span>{list.loading && !list.data ? 'Loading…' : `${formatCount(total)} ${total === 1 ? 'person' : 'people'}`}</span>
          {list.loading && list.data && <span>Updating…</span>}
        </div>
        {list.loading && !list.data ? (
          <div className="flex flex-col gap-sm p-md">{[0, 1, 2, 3, 4].map((k) => <Skeleton key={k} className="h-10 w-full" />)}</div>
        ) : users.length === 0 ? (
          <p className="p-lg text-center font-body text-body-md text-on-surface-variant">No one matches.</p>
        ) : (
          <>
            {/* Phones: cards */}
            <ul className="divide-y divide-outline-variant md:hidden">
              {users.map((user) => (
                <li key={user.id} className="flex flex-col gap-xs p-md">
                  <div className="flex items-center gap-sm">
                    <Link to={`/admin/users/${user.id}`} className="shrink-0"><Avatar name={user.displayName} url={user.avatarUrl} /></Link>
                    <div className="min-w-0 flex-1">
                      <Link to={`/admin/users/${user.id}`} className="block hover:underline"><UserName user={user} className="font-label text-label-lg text-on-surface" /></Link>
                      <p className="truncate font-body text-body-sm text-on-surface-variant">{user.displayName}{showEmails && user.email ? ` · ${user.email}` : ''}</p>
                    </div>
                    <button type="button" onClick={() => setTickFor(user)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">{user.isVerified ? 'Remove tick' : 'Give tick'}</button>
                    {canDelete(user) && (
                      <button type="button" onClick={() => setDeleting(user)} aria-label={`Delete @${user.handle}`} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm text-error">
                        <Icon name="delete" className="text-[16px]" />
                      </button>
                    )}
                  </div>
                  <Pills user={user} />
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {formatCount(user.postCount)} posts · {formatCount(user.followers)} followers · {formatCount(user.following)} following
                  </p>
                  <p className="flex flex-wrap items-center gap-xs font-body text-body-sm text-on-surface-variant">
                    Joined {exactTime(user.createdAt)} · last login {user.lastSignInAt ? exactTime(user.lastSignInAt) : 'never'} <SignInBadges providers={user.providers} />
                  </p>
                  <Link to={`/admin/users/${user.id}`} className="pill-outline min-h-[36px] self-start px-2.5 py-1.5 text-label-sm">
                    Manage: posts, comments, edit
                    <Icon name="chevron_right" className="text-[16px]" />
                  </Link>
                </li>
              ))}
            </ul>

            {/* Larger screens: table */}
            <div className="relative hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] text-left font-body text-body-sm">
                <thead className="bg-surface-secondary text-on-surface-variant">
                  <tr>
                    {['User', 'Joined', 'Status', 'Posts', 'Followers', 'Following', 'Last login', ''].map((head) => (
                      <th key={head || 'actions'} scope="col" className="px-md py-2 font-label">{head || <span className="sr-only">Actions</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {users.map((user) => (
                    <tr key={user.id} className="align-middle">
                      <td className="px-md py-sm">
                        <div className="flex items-center gap-sm">
                          <Avatar name={user.displayName} url={user.avatarUrl} />
                          <div className="min-w-0">
                            <Link to={`/admin/users/${user.id}`} className="hover:underline"><UserName user={user} className="font-label text-label-lg text-on-surface" /></Link>
                            <p className="max-w-[16rem] truncate text-on-surface-variant">{user.displayName}</p>
                            {showEmails && user.email && <p className="max-w-[16rem] truncate text-on-surface-variant">{user.email}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-md py-sm text-on-surface">
                        <span className="flex flex-col">
                          <span>{new Date(user.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                          <span className="text-on-surface-variant">{new Date(user.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
                        </span>
                      </td>
                      <td className="px-md py-sm"><Pills user={user} /></td>
                      <td className="px-md py-sm tabular-nums text-on-surface">{formatCount(user.postCount)}</td>
                      <td className="px-md py-sm tabular-nums text-on-surface">{formatCount(user.followers)}</td>
                      <td className="px-md py-sm tabular-nums text-on-surface">{formatCount(user.following)}</td>
                      <td className="whitespace-nowrap px-md py-sm">
                        <span className="flex flex-col gap-1">
                          <span className="text-on-surface">{user.lastSignInAt ? exactTime(user.lastSignInAt) : 'Never'}</span>
                          {user.lastSignInAt && <span className="text-on-surface-variant">{timeAgo(user.lastSignInAt)}</span>}
                          <SignInBadges providers={user.providers} />
                        </span>
                      </td>
                      <td className="px-md py-sm">
                        <div className="flex justify-end gap-xs">
                          <Link to={`/admin/users/${user.id}`} className="btn-primary min-h-[36px] whitespace-nowrap px-3 py-1.5 text-label-sm">Manage</Link>
                          <button type="button" onClick={() => setTickFor(user)} className="pill-outline whitespace-nowrap min-h-[36px] px-2.5 py-1.5 text-label-sm">
                            {user.isVerified ? 'Remove tick' : 'Give tick'}
                          </button>
                          {canDelete(user) && (
                            <button type="button" onClick={() => setDeleting(user)} className="pill-outline whitespace-nowrap min-h-[36px] px-2.5 py-1.5 text-label-sm text-error">
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {total > ADMIN_PAGE_SIZE && (
          <div className="flex items-center justify-between gap-sm border-t border-outline-variant px-md py-sm">
            <button type="button" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="pill-outline">
              <Icon name="chevron_left" className="text-[16px]" />
              Previous
            </button>
            <span className="font-body text-body-sm text-on-surface-variant">
              Page {page + 1} of {pages}
            </span>
            <button type="button" onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1} className="pill-outline">
              Next
              <Icon name="chevron_right" className="text-[16px]" />
            </button>
          </div>
        )}
      </section>
      <p className="font-body text-body-sm text-on-surface-variant">
        Exports never include email addresses or messages. Deleting an account removes the person’s login, profile, posts, reels,
        stories, comments, likes, follows, messages and notifications. Admin accounts can’t be deleted here.
      </p>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete @${deleting?.handle ?? ''}?`}
        message="Their account and everything they posted, liked, followed or sent will be removed for good. This can’t be undone."
        confirmLabel="Delete account"
        danger
        onConfirm={removeAccount}
        onClose={() => setDeleting(null)}
      />

      <Modal open={Boolean(tickFor)} onClose={() => !busy && setTickFor(null)} title={tickFor?.isVerified ? 'Remove blue tick?' : 'Give a blue tick?'} size="md">
        {tickFor && (
          <div className="flex flex-col gap-md">
            <p className="font-body text-body-md text-on-surface">
              {tickFor.isVerified ? 'The tick will disappear from ' : 'The tick will show next to '}
              <UserName user={tickFor} className="font-label" /> everywhere.
            </p>
            {!tickFor.isVerified && (
              <div className="field">
                <label htmlFor="tick-category" className="field-label">Category</label>
                <select id="tick-category" value={category} onChange={(event) => setCategory(event.target.value as VerifiedCategory)} className="input">
                  {(Object.keys(CATEGORY_LABELS) as VerifiedCategory[]).map((value) => (
                    <option key={value} value={value}>{CATEGORY_LABELS[value]}</option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-sm">
              <button type="button" onClick={() => setTickFor(null)} disabled={busy} className="btn-secondary">Cancel</button>
              <button type="button" onClick={saveTick} disabled={busy} className={tickFor.isVerified ? 'btn-danger' : 'btn-primary'}>
                {busy ? 'Saving…' : tickFor.isVerified ? 'Remove tick' : 'Give tick'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

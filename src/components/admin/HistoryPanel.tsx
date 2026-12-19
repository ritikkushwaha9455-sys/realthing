import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { downloadCsv } from '../../lib/csv';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { ADMIN_PAGE_SIZE, exactTime } from '../../services/admin';
import { fetchHistory, type HistoryActionFilter, type HistoryEntry, type HistoryTypeFilter } from '../../services/adminUser';
import { Icon } from '../ui/Icon';
import { PanelError, Skeleton } from './charts';
import { Pager } from './Pager';
import { useAdminQuery } from './useAdminQuery';

const ACTIONS: [HistoryActionFilter, string][] = [
  ['all', 'Everything'],
  ['deleted', 'Deleted'],
  ['edited', 'Edited'],
  ['blocked', 'Blocked'],
];

const TYPES: [HistoryTypeFilter, string][] = [
  ['all', 'All'],
  ['account', 'Accounts'],
  ['post', 'Posts'],
  ['reel', 'Reels'],
  ['comment', 'Comments'],
  ['story', 'Stories'],
];

const POST_TYPE: Record<string, string> = { photo: 'Photo', reel: 'Reel', thought: 'Thought', song: 'Song', poll: 'Poll' };

/** "Reel deleted", "Profile edited", "Login blocked"… */
function headline(entry: HistoryEntry) {
  const postType = typeof entry.before?.type === 'string' ? POST_TYPE[entry.before.type] ?? 'Post' : 'Post';
  if (entry.action === 'blocked') return 'Login blocked';
  if (entry.action === 'unblocked') return 'Login unblocked';
  if (entry.action === 'edited') {
    if (entry.itemType === 'account') return 'Profile edited';
    if (entry.itemType === 'comment') return 'Comment edited';
    return postType === 'Thought' || postType === 'Poll' ? `${postType} edited` : `${postType} caption edited`;
  }
  if (entry.itemType === 'account') return 'Account deleted';
  if (entry.itemType === 'comment') return 'Comment deleted';
  if (entry.itemType === 'story') return 'Story deleted';
  return `${postType} deleted`;
}

function iconFor(entry: HistoryEntry) {
  if (entry.action === 'edited') return 'edit';
  if (entry.action === 'blocked') return 'block';
  if (entry.action === 'unblocked') return 'how_to_reg';
  return entry.itemType === 'account' ? 'person_off' : 'delete';
}

function whoDidIt(entry: HistoryEntry) {
  const by = entry.doneByHandle ? `@${entry.doneByHandle}` : 'an account that no longer exists';
  switch (entry.doneByKind) {
    case 'admin':
      return `by ${by} (admin)`;
    case 'owner':
      return 'by themself';
    case 'other':
      return `by ${by}`;
    case 'with_account':
      return 'together with their account';
    case 'with_post':
      return 'together with the post it was on';
    default:
      return 'from the Supabase dashboard or automatically';
  }
}

const LABELS: Record<string, string> = {
  email: 'Email', phone: 'Phone', providers: 'Signed in with', joined: 'Joined', last_login: 'Last login', email_confirmed: 'Email confirmed',
  name: 'Name', username: 'Username', bio: 'Bio', location: 'Location', avatar_url: 'Profile photo', private: 'Private account',
  verified: 'Blue tick', posts: 'Posts', reels: 'Reels', comments: 'Comments', stories: 'Stories', followers: 'Followers',
  following: 'Following', messages_sent: 'Messages sent', type: 'Type', text: 'Text', song_title: 'Song', song_artist: 'Artist',
  likes: 'Likes', media_path: 'File', audio_path: 'Audio file', poster_path: 'Cover image', poll_options: 'Poll options',
  posted: 'Posted', post_id: 'Post ID', post_type: 'On a', post_owner: 'Post by', post_text: 'Post text', commented: 'Commented',
  kind: 'Story type', would_end: 'Would have ended',
};

function show(key: string, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (key === 'poll_options' && Array.isArray(value)) {
    return value.map((option) => {
      const o = option as { option?: string; votes?: number };
      return `${o.option ?? ''} (${formatCount(o.votes ?? 0)} votes)`;
    }).join(', ');
  }
  if (key === 'post_owner') return `@${String(value)}`;
  if (key === 'providers' && Array.isArray(value)) return value.map((name) => (name === 'google' ? 'Google' : name === 'email' ? 'Email' : String(name))).join(', ') || null;
  if (key === 'type' || key === 'post_type') return POST_TYPE[String(value)] ?? String(value);
  if (Array.isArray(value)) return value.length ? value.join(', ') : null;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return formatCount(value);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return exactTime(value);
  return String(value);
}

function Details({ entry }: { entry: HistoryEntry }) {
  const keys = [...new Set([...Object.keys(entry.before ?? {}), ...Object.keys(entry.after ?? {})])];
  const rows = keys
    .map((key) => {
      const before = show(key, entry.before?.[key]);
      const after = entry.after ? show(key, entry.after[key]) : null;
      return { key, before, after, changed: Boolean(entry.after) && before !== after };
    })
    .filter((row) => (entry.after ? row.changed || row.key === 'type' : row.before !== null));
  if (!rows.length) return <p className="font-body text-body-sm text-on-surface-variant">No more details.</p>;
  return (
    <dl className="grid gap-x-md gap-y-1 rounded-md bg-surface-secondary p-sm font-body text-body-sm sm:grid-cols-[10rem_1fr]">
      {rows.map((row) => (
        <div key={row.key} className="contents">
          <dt className="font-label text-on-surface-variant">{LABELS[row.key] ?? row.key}</dt>
          <dd className="min-w-0 whitespace-pre-line break-words text-on-surface">
            {entry.after && row.changed ? (
              <>
                <span className="text-on-surface-variant line-through">{row.before ?? '(empty)'}</span>
                <span className="px-1 text-on-surface-variant">→</span>
                <span>{row.after ?? '(empty)'}</span>
              </>
            ) : (
              row.before
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Entry({ entry, showOwner }: { entry: HistoryEntry; showOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const deleted = entry.action === 'deleted';
  const owner = entry.ownerHandle ? `@${entry.ownerHandle}` : entry.ownerEmail ?? 'Unknown account';
  return (
    <li className="flex gap-sm p-md">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${deleted || entry.action === 'blocked' ? 'bg-error/10 text-error' : 'bg-surface-secondary text-on-surface'}`}>
        <Icon name={iconFor(entry)} className="text-[18px]" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex flex-wrap items-baseline gap-x-xs font-body text-body-sm text-on-surface-variant">
          <span className="font-label text-label-lg text-on-surface">{headline(entry)}</span>
          <span>{whoDidIt(entry)}</span>
        </p>
        <p className="font-body text-body-sm text-on-surface-variant">
          <time dateTime={entry.createdAt}><span className="text-on-surface">{exactTime(entry.createdAt)}</span> · {timeAgo(entry.createdAt)}</time>
          {entry.itemCreatedAt && entry.itemType !== 'account' && <> · originally posted {exactTime(entry.itemCreatedAt)}</>}
          {entry.itemCreatedAt && entry.itemType === 'account' && <> · joined {exactTime(entry.itemCreatedAt)}</>}
        </p>
        {showOwner && (
          <p className="break-words font-body text-body-sm text-on-surface-variant">
            {entry.itemType === 'account' ? 'Account: ' : 'Belonged to: '}
            {entry.ownerExists && entry.ownerId ? (
              <Link to={`/admin/users/${entry.ownerId}`} className="font-label text-on-surface underline">{owner}</Link>
            ) : (
              <span className="font-label text-on-surface">{owner}</span>
            )}
            {entry.ownerName && <> · {entry.ownerName}</>}
            {entry.ownerEmail && <> · {entry.ownerEmail}</>}
            {!entry.ownerExists && <> · <span className="text-error">account deleted</span></>}
          </p>
        )}
        {entry.summary && entry.itemType !== 'account' && (
          <p className="line-clamp-3 whitespace-pre-line break-words font-body text-body-md text-on-surface">“{entry.summary}”</p>
        )}
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="inline-flex items-center gap-1 self-start font-label text-label-md text-on-surface-variant hover:text-on-surface">
          <Icon name={open ? 'expand_less' : 'expand_more'} className="text-[18px]" />
          {open ? 'Hide details' : entry.action === 'edited' ? 'What changed' : 'Details'}
        </button>
        {open && <Details entry={entry} />}
      </div>
    </li>
  );
}

/** The permanent history. With ownerId: only one person's history (on their page). */
export function HistoryPanel({ refreshKey, ownerId }: { refreshKey: number; ownerId?: string }) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 300);
  const [action, setAction] = useState<HistoryActionFilter>('all');
  const [type, setType] = useState<HistoryTypeFilter>('all');
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);

  useEffect(() => setPage(0), [term, action, type, ownerId]);
  const list = useAdminQuery(
    () => fetchHistory({ search: term, action, type, owner: ownerId ?? null, limit: ADMIN_PAGE_SIZE, offset: page * ADMIN_PAGE_SIZE }),
    [term, action, type, ownerId, page, refreshKey],
  );
  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;

  async function exportCsv() {
    setExporting(true);
    try {
      const rows: HistoryEntry[] = [];
      for (let offset = 0; offset < 5000; offset += 200) {
        const chunk = await fetchHistory({ search: term, action, type, owner: ownerId ?? null, limit: 200, offset });
        rows.push(...chunk.items);
        if (chunk.items.length < 200) break;
      }
      downloadCsv(`realfeed-history-${action}-${type}.csv`, [
        ['When', 'What', 'Username', 'Name', 'Email', 'Text', 'Done', 'Originally posted / joined'],
        ...rows.map((entry) => [
          entry.createdAt, headline(entry), entry.ownerHandle ?? '', entry.ownerName ?? '', entry.ownerEmail ?? '',
          entry.summary, whoDidIt(entry), entry.itemCreatedAt ?? '',
        ]),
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
            <label htmlFor="history-search" className="sr-only">Search the history</label>
            <Icon name="search" className="input-icon" />
            <input
              id="history-search"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={ownerId ? 'Search text' : 'Name, @username, email or text'}
              className="input pl-10"
            />
          </div>
          <button type="button" onClick={exportCsv} disabled={exporting || !total} className="pill-outline self-start md:self-auto">
            <Icon name="download" className="text-[16px]" />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
        </div>
        <div role="group" aria-label="What happened" className="flex flex-wrap gap-xs">
          {ACTIONS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={action === value} onClick={() => setAction(value)} className="tab-pill">{label}</button>
          ))}
        </div>
        <div role="group" aria-label="What it was" className="flex flex-wrap gap-xs">
          {TYPES.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={type === value} onClick={() => setType(value)} className="tab-pill">{label}</button>
          ))}
        </div>
      </div>

      {list.error && <PanelError message={list.error} onRetry={list.reload} />}

      <section aria-label="History" className="card overflow-hidden">
        <div className="border-b border-outline-variant px-md py-sm font-body text-body-sm text-on-surface-variant">
          {list.loading && !list.data ? 'Loading…' : `${formatCount(total)} ${total === 1 ? 'entry' : 'entries'}`}
        </div>
        {list.loading && !list.data ? (
          <div className="flex flex-col gap-sm p-md">{[0, 1, 2, 3].map((k) => <Skeleton key={k} className="h-14 w-full" />)}</div>
        ) : items.length === 0 ? (
          <p className="p-lg text-center font-body text-body-md text-on-surface-variant">
            Nothing recorded yet. From now on, every deleted account, post, reel, comment and story shows up here.
          </p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {items.map((entry) => <Entry key={entry.id} entry={entry} showOwner={!ownerId} />)}
          </ul>
        )}
        <Pager page={page} total={total} onPage={setPage} />
      </section>
      <p className="font-body text-body-sm text-on-surface-variant">
        The history is kept for good and can’t be deleted from the dashboard. It keeps the text, dates, numbers and details of what
        was removed. Photo and video files themselves are deleted to free up storage. Chats are never recorded.
      </p>
    </div>
  );
}

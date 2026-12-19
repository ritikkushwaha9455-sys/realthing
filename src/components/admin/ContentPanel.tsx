import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { downloadCsv } from '../../lib/csv';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { ADMIN_PAGE_SIZE, deleteContent, exactTime, fetchContent, type ContentItem, type ContentKind, type DateRange } from '../../services/admin';
import { updateCommentAsAdmin, updatePostAsAdmin } from '../../services/adminUser';
import { EditTextModal } from './EditTextModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { PanelError, Skeleton } from './charts';
import { useAdminQuery } from './useAdminQuery';

const NOUN: Record<ContentKind, [string, string]> = { posts: ['post', 'posts'], reels: ['reel', 'reels'], comments: ['comment', 'comments'] };

/** Posts, reels or comments in the chosen date range, newest first, with search and delete. */
export function ContentPanel({ kind, range, refreshKey }: { kind: ContentKind; range: DateRange; refreshKey: number }) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 300);
  const [order, setOrder] = useState<'newest' | 'popular'>('newest');
  const [page, setPage] = useState(0);
  const [removing, setRemoving] = useState<ContentItem | null>(null);
  const [editing, setEditing] = useState<ContentItem | null>(null);
  const [allTime, setAllTime] = useState(false);
  // "All time" ignores the date range above (from 2020 up to today).
  const shownRange: DateRange = allTime ? { key: 'custom', from: '2020-01-01', to: range.to } : range;

  useEffect(() => setPage(0), [term, order, kind, range.from, range.to, allTime]);
  const list = useAdminQuery(
    () => fetchContent({ kind, range: shownRange, search: term, order, limit: ADMIN_PAGE_SIZE, offset: page * ADMIN_PAGE_SIZE }),
    [kind, range.from, range.to, allTime, term, order, page, refreshKey],
  );
  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  const [one, many] = NOUN[kind];

  async function remove() {
    if (!removing) return;
    try {
      await deleteContent(removing);
      toast(`${one[0].toUpperCase()}${one.slice(1)} deleted`);
      setRemoving(null);
      list.reload();
    } catch (problem) {
      toast(errorMessage(problem, 'It could not be deleted. Try again.'));
    }
  }

  function exportCsv() {
    downloadCsv(`realfeed-${many}-${range.from}-to-${range.to}.csv`, [
      ['Created', 'Username', 'Type', 'Text', 'Likes', 'Replies', 'Link'],
      ...items.map((item) => [item.createdAt, item.author.handle, item.type, item.body.slice(0, 200), item.likes, item.replies, `${window.location.origin}/post/${item.postId}`]),
    ]);
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="card flex flex-col gap-sm p-md md:flex-row md:items-center">
        <div className="relative flex-1">
          <label htmlFor="content-search" className="sr-only">Search {many}</label>
          <Icon name="search" className="input-icon" />
          <input id="content-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search ${many} by text`} className="input pl-10" />
        </div>
        <button type="button" aria-pressed={allTime} onClick={() => setAllTime((value) => !value)} className="tab-pill">All time</button>
        {kind !== 'comments' && (
          <div role="group" aria-label="Order" className="flex gap-xs">
            <button type="button" aria-pressed={order === 'newest'} onClick={() => setOrder('newest')} className="tab-pill">Newest</button>
            <button type="button" aria-pressed={order === 'popular'} onClick={() => setOrder('popular')} className="tab-pill">Most liked</button>
          </div>
        )}
        <button type="button" onClick={exportCsv} disabled={!items.length} className="pill-outline">
          <Icon name="download" className="text-[16px]" />
          Export CSV
        </button>
      </div>

      {list.error && <PanelError message={list.error} onRetry={list.reload} />}

      <section aria-label={many} className="card overflow-hidden">
        <div className="border-b border-outline-variant px-md py-sm font-body text-body-sm text-on-surface-variant">
          {list.loading && !list.data ? 'Loading…' : `${formatCount(total)} ${total === 1 ? one : many} ${allTime ? 'in total' : 'in this range'}`}
        </div>
        {list.loading && !list.data ? (
          <div className="flex flex-col gap-sm p-md">{[0, 1, 2, 3].map((k) => <Skeleton key={k} className="h-12 w-full" />)}</div>
        ) : items.length === 0 ? (
          <p className="p-lg text-center font-body text-body-md text-on-surface-variant">No {many} {allTime ? 'yet' : 'in this range'}.</p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {items.map((item) => (
              <li key={item.id} className="flex items-start gap-sm p-md">
                <Avatar name={item.author.displayName} url={item.author.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-xs font-body text-body-sm text-on-surface-variant">
                    <Link to={item.author.id ? `/admin/users/${item.author.id}` : `/u/${item.author.handle}`} className="hover:underline"><UserName user={item.author} className="font-label text-on-surface" badgeClassName="h-[13px] w-[13px]" /></Link>
                    <span>· {kind === 'comments' ? 'comment' : item.type}</span>
                    <time dateTime={item.createdAt}>· <span className="text-on-surface">{exactTime(item.createdAt)}</span> · {timeAgo(item.createdAt)}</time>
                  </p>
                  <p className="line-clamp-2 break-words font-body text-body-md text-on-surface">{item.body || <span className="text-on-surface-variant">No caption</span>}</p>
                  {kind !== 'comments' && (
                    <p className="font-body text-body-sm text-on-surface-variant">{formatCount(item.likes)} likes · {formatCount(item.replies)} replies</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-col gap-xs sm:flex-row">
                  <Link to={`/post/${item.postId}`} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">Open</Link>
                  <button type="button" onClick={() => setEditing(item)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">Edit</button>
                  <button type="button" onClick={() => setRemoving(item)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm text-error" aria-label={`Delete ${one} by ${item.author.handle}`}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {total > ADMIN_PAGE_SIZE && (
          <div className="flex items-center justify-between gap-sm border-t border-outline-variant px-md py-sm">
            <button type="button" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className="pill-outline">
              <Icon name="chevron_left" className="text-[16px]" />
              Previous
            </button>
            <span className="font-body text-body-sm text-on-surface-variant">Page {page + 1} of {pages}</span>
            <button type="button" onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} disabled={page >= pages - 1} className="pill-outline">
              Next
              <Icon name="chevron_right" className="text-[16px]" />
            </button>
          </div>
        )}
      </section>

      <EditTextModal
        open={Boolean(editing)}
        title={kind === 'comments' ? 'Edit comment' : 'Edit caption'}
        label={kind === 'comments' ? 'Comment' : editing?.type === 'poll' ? 'Question' : editing?.type === 'thought' ? 'Text' : 'Caption'}
        initial={editing?.body ?? ''}
        required={kind === 'comments' || editing?.type === 'thought' || editing?.type === 'poll'}
        onClose={() => setEditing(null)}
        onSave={async (body) => {
          if (!editing) return;
          if (kind === 'comments') await updateCommentAsAdmin(editing.id, body);
          else await updatePostAsAdmin(editing.id, body);
          toast('Saved');
          setEditing(null);
          list.reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Delete this ${one}?`}
        message={`It will be removed for everyone${kind === 'comments' ? '' : ', with its files, likes and replies'}. This can’t be undone.`}
        confirmLabel="Delete"
        danger
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

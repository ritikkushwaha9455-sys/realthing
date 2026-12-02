import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { errorMessage } from '../../lib/errors';
import { formatCount } from '../../lib/format';
import { FOLLOW_PAGE, fetchFollowList, type FollowListEntry, type FollowListKind } from '../../services/social';
import type { FollowStatus } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { FollowButton } from './FollowButton';

interface FollowListSheetProps {
  open: boolean;
  kind: FollowListKind;
  onKindChange: (kind: FollowListKind) => void;
  profileId: string;
  handle: string;
  isOwn: boolean;
  counts: { followers: number; following: number } | null;
  onClose: () => void;
  /** Counts changed because of something done in the list. */
  onCountsChange: (delta: { followers?: number; following?: number }) => void;
}

/** Followers / Following: full screen on phones, a centred panel on larger screens. */
export function FollowListSheet({ open, kind, onKindChange, profileId, handle, isOwn, counts, onClose, onCountsChange }: FollowListSheetProps) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 300);
  const [items, setItems] = useState<FollowListEntry[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const closeButton = useRef<HTMLButtonElement>(null);
  const sentinel = useRef<HTMLLIElement>(null);
  const request = useRef(0);

  // First page whenever the list, the search or the person changes.
  useEffect(() => {
    if (!open) return;
    const id = ++request.current;
    setStatus('loading');
    setItems([]);
    fetchFollowList(profileId, kind, term, 0)
      .then((rows) => {
        if (id !== request.current) return;
        setItems(rows);
        setHasMore(rows.length === FOLLOW_PAGE);
        setStatus('ready');
      })
      .catch((problem) => {
        if (id !== request.current) return;
        setError(errorMessage(problem, 'The list didn’t load.'));
        setStatus('error');
      });
  }, [open, profileId, kind, term, retry]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || status !== 'ready') return;
    setLoadingMore(true);
    const id = request.current;
    try {
      const rows = await fetchFollowList(profileId, kind, term, items.length);
      if (id !== request.current) return;
      setItems((current) => [...current, ...rows.filter((row) => !current.some((item) => item.id === row.id))]);
      setHasMore(rows.length === FOLLOW_PAGE);
    } catch {
      /* the button below lets people try again */
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, status, profileId, kind, term, items.length]);

  // Load the next page when the end of the list scrolls into view.
  useEffect(() => {
    const element = sentinel.current;
    if (!element || !hasMore) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void loadMore(), { rootMargin: '200px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, loadMore, items.length]);

  // Esc closes; the page behind doesn't scroll; focus starts on Close.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    };
    window.addEventListener('keydown', onKey);
    closeButton.current?.focus();
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) setSearch('');
  }, [open]);

  if (!open) return null;

  function changeStatus(person: FollowListEntry, next: FollowStatus) {
    setItems((current) => current.map((item) => (item.id === person.id ? { ...item, myStatus: next } : item)));
    if (isOwn) {
      const delta = (next === 'accepted' ? 1 : 0) - (person.myStatus === 'accepted' ? 1 : 0);
      if (delta) onCountsChange({ following: delta });
    }
  }

  const tabs: [FollowListKind, string, number | undefined][] = [
    ['followers', 'Followers', counts?.followers],
    ['following', 'Following', counts?.following],
  ];

  return (
    <div className="fixed inset-0 z-[60] flex items-stretch justify-center md:items-center md:p-lg" role="presentation">
      <button type="button" aria-label="Close list" tabIndex={-1} onClick={onClose} className="absolute inset-0 hidden bg-black/50 md:block" />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={kind === 'followers' ? `Followers of @${handle}` : `Accounts @${handle} follows`}
        className="relative flex h-full w-full flex-col bg-surface md:h-[min(40rem,85vh)] md:max-w-md md:rounded-xl md:border md:border-outline-variant md:shadow-xl"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <header className="flex items-center gap-sm border-b border-outline-variant px-md py-sm">
          <button ref={closeButton} type="button" onClick={onClose} aria-label="Close" className="icon-btn text-on-surface">
            <Icon name="arrow_back" className="text-[22px] md:hidden" />
            <Icon name="close" className="hidden text-[22px] md:inline-block" />
          </button>
          <h2 className="flex-1 truncate text-center font-title text-title-md text-on-surface">@{handle}</h2>
          <span className="w-9" />
        </header>
        <div role="tablist" aria-label="People" className="grid grid-cols-2 border-b border-outline-variant">
          {tabs.map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={kind === value}
              onClick={() => onKindChange(value)}
              className={`border-b-2 py-sm font-label text-label-lg transition-colors ${kind === value ? 'border-on-surface text-on-surface' : 'border-transparent text-on-surface-variant hover:text-on-surface'}`}
            >
              {count === undefined ? label : `${formatCount(count)} ${label.toLowerCase()}`}
            </button>
          ))}
        </div>
        <div className="px-md py-sm">
          <label htmlFor="follow-search" className="sr-only">Search</label>
          <div className="relative">
            <Icon name="search" className="input-icon" />
            <input id="follow-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search username" autoComplete="off" autoCapitalize="none" spellCheck={false} className="input pl-10" />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" role="tabpanel" aria-busy={status === 'loading'}>
          {status === 'loading' ? (
            <ul aria-label="Loading" className="flex flex-col">
              {[0, 1, 2, 3, 4, 5].map((key) => (
                <li key={key} className="flex min-h-[64px] items-center gap-3 px-md">
                  <span className="h-11 w-11 animate-pulse rounded-full bg-surface-secondary" />
                  <span className="h-3.5 w-32 flex-1 animate-pulse rounded bg-surface-secondary" />
                  <span className="h-[34px] w-[6.25rem] animate-pulse rounded-full bg-surface-secondary" />
                </li>
              ))}
            </ul>
          ) : status === 'error' ? (
            <div className="flex flex-col items-center gap-sm px-lg py-xl text-center">
              <Icon name={/private/i.test(error) ? 'lock' : 'cloud_off'} className="text-[28px] text-on-surface-variant" />
              <p className="font-body text-body-md text-on-surface">{/private/i.test(error) ? 'This account is private. Follow it to see this list.' : error}</p>
              {!/private/i.test(error) && (
                <button type="button" onClick={() => setRetry((value) => value + 1)} className="pill-outline">Try again</button>
              )}
            </div>
          ) : items.length === 0 ? (
            <p className="px-lg py-xl text-center font-body text-body-md text-on-surface-variant">
              {term ? 'No one matches.' : kind === 'followers' ? (isOwn ? 'No followers yet.' : 'No followers yet.') : isOwn ? 'You don’t follow anyone yet.' : 'Not following anyone yet.'}
            </p>
          ) : (
            <ul className="flex flex-col pb-md">
              {items.map((person) => {
                const isMe = person.id === user?.id;
                return (
                  <li key={person.id} className="flex min-h-[64px] items-center gap-3 px-md">
                    <Link to={`/u/${person.handle}`} onClick={onClose} className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={`@${person.handle}’s profile`}>
                      <Avatar name={person.displayName} url={person.avatarUrl} className="h-11 w-11" />
                    </Link>
                    <Link to={`/u/${person.handle}`} onClick={onClose} className="flex min-w-0 flex-1 items-center self-stretch hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                      <UserName user={person} at className="font-body text-[15px] font-semibold text-on-surface" badgeClassName="h-4 w-4" />
                    </Link>
                    {!isMe && user && (
                      <FollowButton compact confirmUnfollow name={`@${person.handle}`} targetId={person.id} status={person.myStatus} onChange={(next) => changeStatus(person, next)} />
                    )}
                  </li>
                );
              })}
              {hasMore && (
                <li ref={sentinel} className="flex justify-center py-sm">
                  <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="pill-outline">
                    {loadingMore ? 'Loading…' : 'Load more'}
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

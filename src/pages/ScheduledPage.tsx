import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScheduleControl } from '../components/posts/ScheduleControl';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Icon } from '../components/ui/Icon';
import { Modal } from '../components/ui/Modal';
import { StatusCard } from '../components/ui/StatusCard';
import { useComposer } from '../context/ComposerContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { errorMessage } from '../lib/errors';
import {
  SCHEDULED_CHANGED,
  dayLabel,
  defaultScheduleTime,
  deleteScheduled,
  fetchScheduled,
  formatScheduleTime,
  formatScheduleTimeInline,
  publishDueScheduled,
  rescheduleScheduled,
  scheduleProblem,
  shareScheduledNow,
  type ScheduledItem,
} from '../services/scheduled';

type Filter = 'all' | 'posts' | 'reels' | 'stories';
const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['posts', 'Posts'],
  ['reels', 'Reels'],
  ['stories', 'Stories'],
];

const POST_LABEL: Record<string, string> = { photo: 'Photo', reel: 'Reel', thought: 'Thought', song: 'Song', poll: 'Poll' };
const POST_ICON: Record<string, string> = { photo: 'photo_library', reel: 'movie', thought: 'article', song: 'music_note', poll: 'ballot' };

function typeLabel(item: ScheduledItem) {
  if (item.kind === 'story') return item.storyKind === 'video' ? 'Video story' : item.storyKind === 'text' ? 'Text story' : 'Photo story';
  return POST_LABEL[item.postType ?? 'thought'] ?? 'Post';
}

function matches(item: ScheduledItem, filter: Filter) {
  if (filter === 'all') return true;
  if (filter === 'stories') return item.kind === 'story';
  if (filter === 'reels') return item.postType === 'reel';
  return item.kind === 'post' && item.postType !== 'reel';
}

function Thumb({ item }: { item: ScheduledItem }) {
  const badge = item.kind === 'story' ? 'stories' : item.postType === 'reel' ? 'movie' : null;
  let inner;
  if (item.thumbUrl) inner = <img src={item.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover" />;
  else if (item.videoUrl) inner = <video src={item.videoUrl} muted playsInline preload="metadata" className="h-full w-full object-cover" />;
  else if (item.kind === 'story' && item.storyKind === 'text')
    inner = <span className="flex h-full w-full items-center justify-center font-headline text-[20px] text-white" style={{ background: item.storyBackground ?? '#111' }}>Aa</span>;
  else inner = <Icon name={item.kind === 'story' ? 'stories' : POST_ICON[item.postType ?? 'thought']} className="text-[24px] text-on-surface-variant" />;
  return (
    <span className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-surface-secondary">
      {inner}
      {badge && (
        <span className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur">
          <Icon name={badge} className="text-[12px]" />
        </span>
      )}
    </span>
  );
}

/** /scheduled — like Instagram's "Scheduled content": what will be shared, when, and Share now / Reschedule / Delete. */
export function ScheduledPage() {
  usePageMeta('Scheduled content · realfeed.', 'Posts, reels and stories you scheduled.');
  const { toast } = useToast();
  const { openComposer } = useComposer();
  const [items, setItems] = useState<ScheduledItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [problem, setProblem] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [actionFor, setActionFor] = useState<ScheduledItem | null>(null);
  const [rescheduling, setRescheduling] = useState<ScheduledItem | null>(null);
  const [newTime, setNewTime] = useState<Date>(() => defaultScheduleTime());
  const [deleting, setDeleting] = useState<ScheduledItem | null>(null);
  const [working, setWorking] = useState(false);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setStatus('loading');
    try {
      await publishDueScheduled(); // anything already due goes live first
      setItems(await fetchScheduled());
      setStatus('ready');
    } catch (error) {
      setProblem(errorMessage(error, 'Your scheduled content couldn’t be loaded.'));
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load(true);
    const timer = window.setInterval(() => document.visibilityState === 'visible' && refresh(), 60_000);
    window.addEventListener(SCHEDULED_CHANGED, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(SCHEDULED_CHANGED, refresh);
    };
  }, [load]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([key]) => [key, items.filter((item) => matches(item, key)).length])) as Record<Filter, number>, [items]);
  const groups = useMemo(() => {
    const map = new Map<string, ScheduledItem[]>();
    for (const item of items.filter((entry) => matches(entry, filter))) {
      const label = dayLabel(new Date(item.publishAt));
      map.set(label, [...(map.get(label) ?? []), item]);
    }
    return [...map.entries()];
  }, [items, filter]);

  async function shareNow(item: ScheduledItem) {
    setWorking(true);
    try {
      await shareScheduledNow(item.id);
      setItems((list) => list.filter((entry) => entry.id !== item.id));
      setActionFor(null);
      toast(item.kind === 'story' ? 'Added to your story' : `${typeLabel(item)} shared`);
    } catch (error) {
      toast(errorMessage(error, 'It couldn’t be shared. Try again.'));
    } finally {
      setWorking(false);
    }
  }

  async function saveTime() {
    if (!rescheduling) return;
    setWorking(true);
    try {
      await rescheduleScheduled(rescheduling.id, newTime);
      setItems((list) =>
        list
          .map((entry) => (entry.id === rescheduling.id ? { ...entry, publishAt: newTime.toISOString(), status: 'scheduled' as const, error: null } : entry))
          .sort((a, b) => a.publishAt.localeCompare(b.publishAt)),
      );
      toast(`Rescheduled for ${formatScheduleTimeInline(newTime)}`);
      setRescheduling(null);
    } catch (error) {
      toast(errorMessage(error, 'It couldn’t be rescheduled. Try again.'));
    } finally {
      setWorking(false);
    }
  }

  async function remove() {
    if (!deleting) return;
    try {
      await deleteScheduled(deleting);
      setItems((list) => list.filter((entry) => entry.id !== deleting.id));
      toast('Deleted');
      setDeleting(null);
    } catch (error) {
      toast(errorMessage(error, 'It couldn’t be deleted. Try again.'));
    }
  }

  const sheetRow = 'flex min-h-[52px] w-full items-center gap-sm px-md text-left font-body text-[17px] transition-colors hover:bg-surface-secondary disabled:opacity-50';

  return (
    <div className="flex flex-col gap-lg">
      <section className="flex flex-col gap-xs">
        <p className="font-label text-label-md uppercase text-on-surface-variant">Your content</p>
        <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">Scheduled content</h1>
        <p className="font-body text-body-md text-on-surface-variant">Posts, reels and stories you scheduled. Each one is shared automatically at its time.</p>
      </section>

      <div role="tablist" aria-label="Show" className="flex rounded-[10px] bg-surface-secondary p-[2px]">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={`flex-1 rounded-[8px] px-xs py-1.5 font-label text-[14px] transition ${filter === key ? 'bg-surface text-on-surface shadow-[0_3px_8px_rgba(0,0,0,0.12),0_3px_1px_rgba(0,0,0,0.04)]' : 'text-on-surface-variant hover:text-on-surface'}`}
          >
            {label}
            {status === 'ready' && counts[key] > 0 && <span className="ml-1 tabular-nums opacity-70">{counts[key]}</span>}
          </button>
        ))}
      </div>

      {status === 'loading' && (
        <div className="card flex flex-col divide-y divide-outline-variant">
          {[0, 1, 2].map((key) => (
            <div key={key} className="flex items-center gap-sm p-md">
              <span className="h-16 w-16 animate-pulse rounded-[12px] bg-surface-secondary" />
              <span className="flex flex-1 flex-col gap-2">
                <span className="h-4 w-1/3 animate-pulse rounded bg-surface-secondary" />
                <span className="h-4 w-2/3 animate-pulse rounded bg-surface-secondary" />
              </span>
            </div>
          ))}
        </div>
      )}

      {status === 'error' && <StatusCard icon="cloud_off" title="Couldn’t load scheduled content." text={problem ?? 'Check your connection, then try again.'} action={<button type="button" onClick={() => void load()} className="btn-secondary px-md py-2">Try again</button>} />}

      {status === 'ready' && groups.length === 0 && (
        <div className="card flex flex-col items-center gap-sm px-lg py-2xl text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-secondary">
            <Icon name="calendar_today" className="text-[26px] text-on-surface" />
          </span>
          <h2 className="font-title text-title-lg text-on-surface">{filter === 'all' ? 'Nothing scheduled' : `No scheduled ${filter}`}</h2>
          <p className="max-w-sm font-body text-body-md text-on-surface-variant">
            When you share a post, reel or story, turn on <strong className="font-label text-on-surface">Schedule</strong> and pick a time. It waits here until then.
          </p>
          <button type="button" onClick={openComposer} className="btn-primary mt-xs py-2.5">
            <Icon name="add" className="text-[18px]" />
            Create a post
          </button>
        </div>
      )}

      {status === 'ready' &&
        groups.map(([label, list]) => (
          <section key={label} aria-label={label} className="flex flex-col gap-xs">
            <h2 className="px-sm font-label text-[13px] uppercase tracking-wide text-on-surface-variant">
              {label} <span className="font-body normal-case tracking-normal">· {list.length}</span>
            </h2>
            <ul className="card divide-y divide-outline-variant overflow-hidden">
              {list.map((item) => {
                const time = new Date(item.publishAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
                const text = item.body || item.songTitle || (item.kind === 'story' ? 'Story' : 'No caption');
                return (
                  <li key={item.id} className="flex items-center gap-sm p-sm pl-md">
                    <Thumb item={item} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-xs font-body text-[13px] text-on-surface-variant">
                        <span className="font-label text-on-surface">{typeLabel(item)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Icon name="schedule" className="text-[13px]" />
                          {time}
                        </span>
                      </p>
                      <p className={`line-clamp-2 break-words font-body text-[15px] ${item.body || item.songTitle ? 'text-on-surface' : 'text-on-surface-variant'}`}>{text}</p>
                      {item.status === 'failed' && (
                        <p className="mt-0.5 inline-flex items-start gap-1 font-body text-[13px] text-error">
                          <Icon name="error" className="mt-[1px] shrink-0 text-[14px]" />
                          Couldn’t be shared{item.error ? `: ${item.error.replace(/[.\s]+$/, '')}` : ''}. Try Share now or Reschedule.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActionFor(item)}
                      aria-label={`Options for ${typeLabel(item).toLowerCase()} scheduled ${formatScheduleTime(item.publishAt)}`}
                      className="icon-btn h-11 w-11 shrink-0 text-on-surface"
                    >
                      <Icon name="more" className="text-[22px]" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

      {status === 'ready' && items.length > 0 && (
        <p className="px-sm font-body text-body-sm text-on-surface-variant">
          Times are in your time zone. Stories stay up for 24 hours from the time they’re shared. You can schedule up to 75 days ahead.
        </p>
      )}

      {/* Action sheet: Share now · Reschedule · Delete */}
      <Modal open={Boolean(actionFor)} onClose={() => !working && setActionFor(null)} title={actionFor ? `${typeLabel(actionFor)} · ${formatScheduleTime(actionFor.publishAt)}` : ''} locked={working} size="md">
        {actionFor && (
          <div className="flex flex-col gap-sm">
            <div className="overflow-hidden rounded-[12px] border border-outline-variant">
              <button type="button" disabled={working} onClick={() => void shareNow(actionFor)} className={sheetRow}>
                <Icon name="send" className="text-[20px] text-on-surface" />
                <span className="flex-1 text-on-surface">{working ? 'Sharing…' : 'Share now'}</span>
              </button>
              <button
                type="button"
                disabled={working}
                onClick={() => {
                  const current = new Date(actionFor.publishAt);
                  setNewTime(scheduleProblem(current) ? defaultScheduleTime() : current);
                  setRescheduling(actionFor);
                  setActionFor(null);
                }}
                className={`${sheetRow} border-t border-outline-variant`}
              >
                <Icon name="calendar_today" className="text-[20px] text-on-surface" />
                <span className="flex-1 text-on-surface">Reschedule</span>
              </button>
              <button
                type="button"
                disabled={working}
                onClick={() => {
                  setDeleting(actionFor);
                  setActionFor(null);
                }}
                className={`${sheetRow} border-t border-outline-variant`}
              >
                <Icon name="delete" className="text-[20px] text-error" />
                <span className="flex-1 text-error">Delete</span>
              </button>
            </div>
            <button type="button" onClick={() => setActionFor(null)} disabled={working} className="btn-secondary w-full">
              Cancel
            </button>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(rescheduling)} onClose={() => !working && setRescheduling(null)} title="Reschedule" locked={working} size="md">
        {rescheduling && (
          <div className="flex flex-col gap-md">
            <ScheduleControl value={newTime} onChange={setNewTime} disabled={working} label={`${typeLabel(rescheduling)} will be shared`} showLink={false} />
            <div className="flex justify-end gap-sm">
              <button type="button" onClick={() => setRescheduling(null)} disabled={working} className="btn-secondary px-md py-2.5">
                Cancel
              </button>
              <button type="button" onClick={() => void saveTime()} disabled={working || Boolean(scheduleProblem(newTime))} className="btn-primary py-2.5">
                {working ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete this scheduled ${deleting ? typeLabel(deleting).toLowerCase() : 'post'}?`}
        message="It won’t be shared, and its photo, video or song will be removed. This can’t be undone."
        confirmLabel="Delete"
        danger
        onConfirm={remove}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

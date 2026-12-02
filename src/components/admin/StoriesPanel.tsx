import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { deleteStoryAsAdmin, exactTime, fetchAdminStories, type AdminAnalytics, type AdminStory } from '../../services/admin';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { UserName } from '../ui/UserName';
import { DayBars, PanelError, Skeleton, StatTile } from './charts';
import { useAdminQuery, type AdminQuery } from './useAdminQuery';

const PAGE = 30;

export function StoriesPanel({ analytics, refreshKey }: { analytics: AdminQuery<AdminAnalytics>; refreshKey: number }) {
  const { toast } = useToast();
  const [page, setPage] = useState(0);
  const [removing, setRemoving] = useState<AdminStory | null>(null);
  const list = useAdminQuery(() => fetchAdminStories(PAGE, page * PAGE), [page, refreshKey]);
  const t = analytics.data?.totals;
  const loading = analytics.loading && !analytics.data;

  async function remove() {
    if (!removing) return;
    try {
      await deleteStoryAsAdmin(removing);
      toast('Story deleted');
      setRemoving(null);
      list.reload();
    } catch (problem) {
      toast(errorMessage(problem, 'It could not be deleted. Run the latest SQL update and try again.'));
    }
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="grid grid-cols-2 gap-sm md:grid-cols-3 md:gap-md">
        <StatTile loading={loading} icon="stories" label="Live now" value={t?.storiesActive} note="Disappear after 24 hours" />
        <StatTile loading={loading} icon="stories" label="Shared in this range" value={t?.storiesInRange} />
        <StatTile loading={loading} icon="database" label="Rows kept (incl. expired)" value={t?.stories} note={<Link to="/admin/usage" className="underline">Free up space</Link>} />
      </div>
      <DayBars loading={loading} title="Story uploads" data={(analytics.data?.days ?? []).map((d) => ({ day: d.day, value: d.stories ?? 0 }))} />

      {list.error && <PanelError message={list.error} onRetry={list.reload} />}
      <section aria-label="Stories" className="card overflow-hidden">
        <h2 className="border-b border-outline-variant px-md py-sm font-title text-title-md text-on-surface">Latest stories</h2>
        {list.loading && !list.data ? (
          <div className="flex flex-col gap-sm p-md">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-12 w-full" />)}</div>
        ) : !list.data?.length ? (
          <p className="p-lg text-center font-body text-body-md text-on-surface-variant">No stories yet.</p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {list.data.map((story) => (
              <li key={story.id} className="flex items-center gap-sm p-md">
                <Avatar name={story.display_name} url={story.avatar_url} />
                <div className="min-w-0 flex-1">
                  <Link to={`/u/${story.handle}`} className="hover:underline">
                    <UserName user={{ handle: story.handle, isVerified: story.is_verified }} className="font-label text-label-lg text-on-surface" />
                  </Link>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {story.kind} · {story.stickers} {story.stickers === 1 ? 'sticker' : 'stickers'} · {formatCount(story.views)} views · {formatCount(story.reactions)} reactions
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant" title={exactTime(story.created_at)}>
                    {timeAgo(story.created_at)} · {story.active ? <span className="text-on-surface">live</span> : 'expired'}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-xs sm:flex-row">
                  {story.active && <Link to={`/stories/${story.id}`} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">Open</Link>}
                  <button type="button" onClick={() => setRemoving(story)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm text-error" aria-label={`Delete story by ${story.handle}`}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {(page > 0 || (list.data?.length ?? 0) === PAGE) && (
          <div className="flex justify-between border-t border-outline-variant px-md py-sm">
            <button type="button" className="pill-outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</button>
            <button type="button" className="pill-outline" disabled={(list.data?.length ?? 0) < PAGE} onClick={() => setPage((p) => p + 1)}>Next</button>
          </div>
        )}
      </section>
      <ConfirmDialog open={Boolean(removing)} title="Delete this story?" message="It will be removed for everyone right away, with its file." confirmLabel="Delete" danger onConfirm={remove} onClose={() => setRemoving(null)} />
    </div>
  );
}

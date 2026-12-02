import { Link } from 'react-router-dom';
import { formatCount, timeAgo } from '../../lib/format';
import { MEDIA_WORKER_URL } from '../../lib/r2';
import { exactTime, fetchR2Usage, fetchUsage, formatBytes, formatDay, type AdminAnalytics, type DateRange, type RecentEvent } from '../../services/admin';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { DayBars, PanelError, SectionTitle, Skeleton, StatTile, UsageMeter } from './charts';
import { loadLimits } from './limits';
import { R2_FREE } from './R2Section';
import { useAdminQuery, type AdminQuery } from './useAdminQuery';

export const ACTIVE_NOTE = 'Active = signed-in people who opened Realfeed, posted, replied, liked, sent a message or used stories.';

export function trackingNote(analytics: AdminAnalytics | null) {
  if (!analytics) return null;
  if (!analytics.trackingSince) return 'Page visits are not being counted yet, so “active” only includes posting, liking, messaging and stories.';
  const since = analytics.trackingSince.slice(0, 10);
  return since > analytics.from ? `Page visits are counted from ${formatDay(since, true)}; earlier days only include posting, liking, messaging and stories.` : null;
}

const RECENT: Record<RecentEvent['kind'], { icon: string; text: (event: RecentEvent) => string }> = {
  signup: { icon: 'person_add', text: () => 'joined Realfeed' },
  post: { icon: 'edit_note', text: (event) => `shared a ${event.detail === 'reel' ? 'reel' : event.detail ?? 'post'}` },
  report: { icon: 'flag', text: (event) => `’s post was reported${event.detail ? ` (${event.detail.replace(/_/g, ' ')})` : ''}` },
  verification: { icon: 'verified_user', text: () => 'asked for a blue tick' },
};

export function OverviewPanel({ analytics, range, refreshKey }: { analytics: AdminQuery<AdminAnalytics>; range: DateRange; refreshKey: number }) {
  const usage = useAdminQuery(fetchUsage, [refreshKey]);
  const r2 = useAdminQuery(() => (MEDIA_WORKER_URL ? fetchR2Usage() : Promise.resolve(null)), [refreshKey]);
  const r2Pct = r2.data ? r2.data.totalBytes / (R2_FREE.storageGb * 1024 ** 3) : 0;
  const a = analytics.data;
  const t = a?.totals;
  const loading = analytics.loading && !a;
  const limits = loadLimits();
  const dbPct = usage.data ? usage.data.database.bytes / (limits.databaseMb * 1024 ** 2) : 0;
  const filesPct = usage.data?.storage ? usage.data.storage.totalBytes / (limits.storageGb * 1024 ** 3) : 0;
  const pending = t ? t.reportsOpen + (t.verificationPending ?? 0) : null;
  const note = trackingNote(a);

  const alerts: { icon: string; text: string; to: string; action: string }[] = [];
  if (t && t.reportsOpen > 0) alerts.push({ icon: 'flag', text: `${formatCount(t.reportsOpen)} reported ${t.reportsOpen === 1 ? 'post is' : 'posts are'} waiting for review.`, to: '/admin/reports', action: 'Review' });
  if (t?.verificationPending) alerts.push({ icon: 'verified_user', text: `${formatCount(t.verificationPending)} blue-tick ${t.verificationPending === 1 ? 'request' : 'requests'} waiting.`, to: '/admin/verification', action: 'Open' });
  if (r2Pct >= 0.8) alerts.push({ icon: 'warning', text: `Cloudflare R2 is at ${Math.round(r2Pct * 100)}% of the free ${R2_FREE.storageGb} GB.`, to: '/admin/usage', action: 'See usage' });
  if (dbPct >= 0.8) alerts.push({ icon: 'warning', text: `Database is at ${Math.round(dbPct * 100)}% of your plan limit.`, to: '/admin/usage', action: 'See usage' });
  if (filesPct >= 0.8) alerts.push({ icon: 'warning', text: `File storage is at ${Math.round(filesPct * 100)}% of your plan limit.`, to: '/admin/usage', action: 'See usage' });

  return (
    <div className="flex flex-col gap-lg">
      {analytics.error && <PanelError message={analytics.error} onRetry={analytics.reload} />}

      {alerts.length > 0 && (
        <section aria-label="Needs attention" className="flex flex-col gap-xs">
          {alerts.map((alert) => (
            <Link key={alert.text} to={alert.to} className="card flex items-center gap-sm border-error/40 p-sm px-md hover:border-error">
              <Icon name={alert.icon} className="text-[18px] text-error" />
              <span className="flex-1 font-body text-body-md text-on-surface">{alert.text}</span>
              <span className="inline-flex items-center font-label text-label-md text-on-surface">
                {alert.action}
                <Icon name="chevron_right" className="text-[18px]" />
              </span>
            </Link>
          ))}
        </section>
      )}

      <SectionTitle note="Live totals from the database">At a glance</SectionTitle>
      <div className="grid grid-cols-2 gap-sm md:grid-cols-3 md:gap-md xl:grid-cols-4">
        <StatTile loading={loading} icon="group" label="Registered users" value={t?.users} note={a ? `+${formatCount(a.range.newUsers)} in this range` : undefined} to="/admin/users" />
        <StatTile loading={loading} icon="activity" label="Active today" value={a?.active.today} />
        <StatTile loading={loading} icon="activity" label="Active · 7 days" value={a?.active.d7} />
        <StatTile loading={loading} icon="activity" label="Active · 30 days" value={a?.active.d30} />
        <StatTile loading={loading} icon="person_add" label="New signups today" value={t?.signupsToday} />
        <StatTile loading={loading} icon="article" label="Posts" value={t?.posts} note={a ? `+${formatCount(a.range.posts)} in this range` : undefined} to="/admin/posts" />
        <StatTile loading={loading} icon="movie" label="Reels" value={t?.reels} note={a ? `+${formatCount(a.range.reels)} in this range` : undefined} to="/admin/reels" />
        <StatTile loading={loading} icon="stories" label="Stories" value={t?.stories} note={t?.storiesActive !== null && t ? `${formatCount(t.storiesActive ?? 0)} live now` : 'Not set up'} to="/admin/stories" />
        <StatTile loading={loading} icon="chat_bubble_outline" label="Comments" value={t?.comments} to="/admin/comments" />
        <StatTile loading={loading} icon="favorite" label="Likes" value={t?.likes} />
        <StatTile loading={loading} icon="diversity_3" label="Follow relationships" value={t?.follows} note={t?.followRequests ? `${formatCount(t.followRequests)} requests waiting` : undefined} />
        <StatTile loading={loading} icon="messages" label="Direct messages" value={t?.messages} note={t?.conversations !== null && t ? `${formatCount(t.conversations ?? 0)} conversations` : 'Not set up'} to="/admin/messages" />
        <StatTile loading={loading} icon="flag" label="Reports (all time)" value={t?.reports} note={t ? `${formatCount(t.reportsOpen)} posts open` : undefined} to="/admin/reports" />
        <StatTile loading={loading} icon="shield_person" label="Pending moderation" value={pending} alert={Boolean(pending)} note="Reports + blue-tick requests" to="/admin/reports" />
      </div>
      <p className="-mt-sm font-body text-body-sm text-on-surface-variant">{ACTIVE_NOTE} {note}</p>

      <SectionTitle note={a ? `${formatDay(a.from, true)} – ${formatDay(a.to, true)}` : undefined}>Trends</SectionTitle>
      <div className="grid grid-cols-1 gap-md md:grid-cols-2 xl:grid-cols-3">
        <DayBars loading={loading} title="New users" data={(a?.days ?? []).map((d) => ({ day: d.day, value: d.newUsers }))} />
        <DayBars loading={loading} title="Active people per day" data={(a?.days ?? []).map((d) => ({ day: d.day, value: d.active }))} totalLabel={() => `${formatCount(a?.range.active ?? 0)} different people`} />
        <DayBars loading={loading} title="Engagement (likes + replies)" data={(a?.days ?? []).map((d) => ({ day: d.day, value: d.likes + d.comments }))} />
      </div>

      <SectionTitle
        note="Measured from the database just now"
        action={
          <Link to="/admin/usage" className="pill-outline">
            <Icon name="database" className="text-[16px]" />
            Storage & usage
          </Link>
        }
      >
        Storage
      </SectionTitle>
      {usage.error ? (
        <PanelError message={usage.error} onRetry={usage.reload} />
      ) : (
        <div className="grid grid-cols-1 gap-md md:grid-cols-2">
          <UsageMeter loading={usage.loading && !usage.data} icon="database" label="Database" used={usage.data?.database.bytes ?? null} limit={limits.databaseMb * 1024 ** 2} format={formatBytes} />
          <UsageMeter loading={usage.loading && !usage.data} icon="hard_drive" label={MEDIA_WORKER_URL ? 'Files in Supabase' : 'Files (photos, videos, audio)'} used={usage.data?.storage?.totalBytes ?? null} limit={limits.storageGb * 1024 ** 3} format={formatBytes} note={usage.data?.storage ? `${formatCount(usage.data.storage.totalFiles)} files` : undefined} />
          {MEDIA_WORKER_URL && (
            <UsageMeter
              loading={r2.loading && !r2.data}
              icon="hard_drive"
              label="Files in Cloudflare R2"
              used={r2.data?.totalBytes ?? null}
              limit={R2_FREE.storageGb * 1024 ** 3}
              format={formatBytes}
              note={r2.data ? `${formatCount(r2.data.totalFiles)} files · ${R2_FREE.storageGb} GB free · details in Storage & usage` : r2.error ? 'Couldn’t read R2 usage.' : !r2.loading ? 'Run supabase/upgrade-r2-media.sql to see R2 usage.' : undefined}
            />
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-md xl:grid-cols-2">
        <section aria-label="Recent activity" className="card-section min-w-0">
          <h3 className="font-title text-title-md text-on-surface">Recent activity</h3>
          {loading ? (
            <div className="flex flex-col gap-sm">{[0, 1, 2, 3].map((k) => <Skeleton key={k} className="h-6 w-full" />)}</div>
          ) : !a?.recent.length ? (
            <p className="font-body text-body-md text-on-surface-variant">Nothing yet.</p>
          ) : (
            <ul className="divide-y divide-outline-variant">
              {a.recent.map((event, index) => {
                const meta = RECENT[event.kind] ?? RECENT.post;
                const body = (
                  <>
                    <Icon name={meta.icon} className="text-[18px] text-on-surface-variant" />
                    <span className="min-w-0 flex-1 truncate font-body text-body-md text-on-surface">
                      <UserName user={{ handle: event.handle, isVerified: event.isVerified }} className="font-label" badgeClassName="h-[13px] w-[13px]" /> {meta.text(event)}
                    </span>
                    <span className="shrink-0 font-body text-body-sm text-on-surface-variant" title={exactTime(event.at)}>{timeAgo(event.at)}</span>
                  </>
                );
                return (
                  <li key={`${event.kind}-${event.at}-${index}`}>
                    {event.postId ? (
                      <Link to={`/post/${event.postId}`} className="flex items-center gap-sm py-sm hover:underline">{body}</Link>
                    ) : (
                      <Link to={`/u/${event.handle}`} className="flex items-center gap-sm py-sm hover:underline">{body}</Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label="Top content" className="card-section min-w-0">
          <h3 className="font-title text-title-md text-on-surface">Top content in this range</h3>
          {loading ? (
            <div className="flex flex-col gap-sm">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-6 w-full" />)}</div>
          ) : !a?.topPosts.length ? (
            <p className="font-body text-body-md text-on-surface-variant">No posts in this range.</p>
          ) : (
            <ol className="divide-y divide-outline-variant">
              {a.topPosts.map((post, index) => (
                <li key={post.id}>
                  <Link to={`/post/${post.id}`} className="flex items-start gap-sm py-sm hover:underline">
                    <span className="w-5 font-headline text-title-md tabular-nums text-on-surface-variant">{index + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-body text-body-md text-on-surface">{post.body || `${post.type} without a caption`}</span>
                      <UserName user={{ handle: post.handle, isVerified: post.is_verified }} className="font-body text-body-sm text-on-surface-variant" badgeClassName="h-[12px] w-[12px]" />
                    </span>
                    <span className="shrink-0 font-body text-body-sm text-on-surface-variant">
                      {formatCount(post.likes)} likes · {formatCount(post.replies)} replies
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
      <p className="font-body text-body-sm text-on-surface-variant">Range: {range.from} to {range.to} · times in your time zone ({a?.timezone ?? '…'}).</p>
    </div>
  );
}

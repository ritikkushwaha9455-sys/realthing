import { Link } from 'react-router-dom';
import { formatCount, timeAgo } from '../../lib/format';
import { MEDIA_WORKER_URL } from '../../lib/r2';
import { exactTime, fetchR2Usage, fetchUsage, formatBytes, formatDay, type AdminAnalytics, type DateRange, type RecentEvent } from '../../services/admin';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { AreaTrend, DayBars, Donut, PanelError, SectionTitle, Skeleton, StatTile, UsageMeter } from './charts';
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

const RECENT: Record<RecentEvent['kind'], { icon: string; tone: string; text: (event: RecentEvent) => string }> = {
  signup: { icon: 'person_add', tone: 'bg-primary/10 text-primary', text: () => 'joined Realfeed' },
  post: { icon: 'edit_note', tone: 'bg-[#D6246E]/10 text-[#B01E5B] dark:bg-[#F0508A]/15 dark:text-[#F7A3C2]', text: (event) => `shared a ${event.detail === 'reel' ? 'reel' : event.detail ?? 'post'}` },
  report: { icon: 'flag', tone: 'bg-error/10 text-error', text: (event) => `’s post was reported${event.detail ? ` (${event.detail.replace(/_/g, ' ')})` : ''}` },
  verification: { icon: 'verified_user', tone: 'bg-[#0EA5E9]/10 text-[#0369A1] dark:bg-[#38BDF8]/15 dark:text-[#7DD3FC]', text: () => 'asked for a blue tick' },
};

/** The violet "today" card at the top: what happened and what is waiting for you. */
function Briefing({ analytics, loading }: { analytics: AdminAnalytics | null; loading: boolean }) {
  const t = analytics?.totals;
  const reports = t?.reportsOpen ?? 0;
  const ticks = t?.verificationPending ?? 0;
  const pending = reports + ticks;
  const time = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const cards = [
    {
      icon: 'flag',
      title: reports ? `${formatCount(reports)} reported ${reports === 1 ? 'post' : 'posts'}` : 'No reported posts',
      sub: reports ? 'Waiting for your review' : 'All clear',
      to: '/admin/reports',
    },
    {
      icon: 'verified_user',
      title: ticks ? `${formatCount(ticks)} blue-tick ${ticks === 1 ? 'request' : 'requests'}` : 'No blue-tick requests',
      sub: ticks ? 'Approve or reject' : 'All clear',
      to: '/admin/verification',
    },
    {
      icon: 'person_add',
      title: `${formatCount(t?.signupsToday ?? 0)} joined today`,
      sub: `+${formatCount(analytics?.range.newUsers ?? 0)} in this range`,
      to: '/admin/users',
    },
  ];
  return (
    <section aria-label="Today’s briefing" className="relative overflow-hidden rounded-[24px] bg-[linear-gradient(118deg,#1C1150_0%,#35208A_48%,#5636E8_100%)] p-lg text-white shadow-[0_28px_56px_-28px_rgba(76,52,180,0.75)] md:p-xl">
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-28 h-80 w-80 rounded-full bg-[#D62976] opacity-40 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-36 right-1/3 h-72 w-72 rounded-full bg-[#FA7E1E] opacity-25 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -left-16 top-1/2 h-56 w-56 rounded-full bg-[#4F5BD5] opacity-30 blur-3xl" />
      <div className="relative flex flex-col gap-lg">
        <p className="flex items-center gap-sm font-label text-[12px] uppercase tracking-[0.1em] text-white/80">
          <span className="admin-brand-gradient flex h-6 w-6 items-center justify-center rounded-full">
            <Icon name="insights" className="text-[13px] text-white" />
          </span>
          Today’s briefing · {time}
        </p>
        {loading ? (
          <span className="block h-10 w-3/4 animate-pulse rounded-lg bg-white/15" />
        ) : (
          <h2 className="max-w-3xl font-headline text-[26px] leading-[1.15] tracking-tight md:text-[34px]">
            {formatCount(analytics?.active.today ?? 0)} people active today.{' '}
            <span className="text-white/80">
              {pending ? `${formatCount(pending)} ${pending === 1 ? 'thing needs' : 'things need'} your review.` : 'Nothing is waiting for review.'}
            </span>
          </h2>
        )}
        <div className="grid grid-cols-1 gap-sm sm:grid-cols-3">
          {cards.map((card) => (
            <Link
              key={card.to}
              to={card.to}
              className="group flex items-center gap-sm rounded-2xl bg-white/[0.1] p-sm ring-1 ring-white/15 backdrop-blur-md transition hover:bg-white/[0.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15">
                <Icon name={card.icon} className="text-[19px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-label text-label-lg text-white">{card.title}</span>
                <span className="block truncate font-body text-body-sm text-white/85">{card.sub}</span>
              </span>
              <Icon name="chevron_right" className="shrink-0 text-[18px] text-white/80 transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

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

  // Reports and blue ticks are in the briefing card; only storage warnings stay as banners.
  const alerts: { icon: string; text: string; to: string; action: string }[] = [];
  if (r2Pct >= 0.8) alerts.push({ icon: 'warning', text: `Cloudflare R2 is at ${Math.round(r2Pct * 100)}% of the free ${R2_FREE.storageGb} GB.`, to: '/admin/usage', action: 'See usage' });
  if (dbPct >= 0.8) alerts.push({ icon: 'warning', text: `Database is at ${Math.round(dbPct * 100)}% of your plan limit.`, to: '/admin/usage', action: 'See usage' });
  if (filesPct >= 0.8) alerts.push({ icon: 'warning', text: `File storage is at ${Math.round(filesPct * 100)}% of your plan limit.`, to: '/admin/usage', action: 'See usage' });

  // Nested groups: today ⊂ this week ⊂ this month ⊂ everyone.
  const users = t?.users ?? 0;
  const today = a?.active.today ?? 0;
  const week = Math.max(0, (a?.active.d7 ?? 0) - today);
  const month = Math.max(0, (a?.active.d30 ?? 0) - (a?.active.d7 ?? 0));
  const quiet = Math.max(0, users - (a?.active.d30 ?? 0));
  const monthPct = users ? Math.round(((a?.active.d30 ?? 0) / users) * 100) : 0;

  return (
    <div className="flex flex-col gap-lg">
      {analytics.error && <PanelError message={analytics.error} onRetry={analytics.reload} />}

      {alerts.length > 0 && (
        <section aria-label="Needs attention" className="flex flex-col gap-xs">
          {alerts.map((alert) => (
            <Link key={alert.text} to={alert.to} className="card flex items-center gap-sm p-sm px-md ring-1 ring-error/40 hover:ring-error">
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

      <Briefing analytics={a ?? null} loading={loading} />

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
        <DayBars
          loading={loading}
          title="Active people per day"
          data={(a?.days ?? []).map((d) => ({ day: d.day, value: d.active }))}
          headline={a?.range.active ?? 0}
          totalLabel={() => 'different people in this range'}
        />
        <Donut
          loading={loading}
          title="Community this month"
          center={`${monthPct}%`}
          centerNote="of members active in 30 days"
          slices={[
            { label: 'Active today', value: today, stroke: 'stroke-[#6D4AFF] dark:stroke-[#9D85FF]', fill: 'fill-[#6D4AFF] dark:fill-[#9D85FF]' },
            { label: 'Also active this week', value: week, stroke: 'stroke-[#9F88FF] dark:stroke-[#7058D4]', fill: 'fill-[#9F88FF] dark:fill-[#7058D4]' },
            { label: 'Also active this month', value: month, stroke: 'stroke-[#C9BCFF] dark:stroke-[#4C3E8E]', fill: 'fill-[#C9BCFF] dark:fill-[#4C3E8E]' },
            { label: 'Not active in 30 days', value: quiet, stroke: 'stroke-[#E4DFF3] dark:stroke-[#332B52]', fill: 'fill-[#E4DFF3] dark:fill-[#332B52]' },
          ]}
        />
        <DayBars loading={loading} title="New users" data={(a?.days ?? []).map((d) => ({ day: d.day, value: d.newUsers }))} totalLabel={() => 'joined in this range'} />
        <AreaTrend
          loading={loading}
          className="md:col-span-2"
          title="Engagement (likes + replies)"
          data={(a?.days ?? []).map((d) => ({ day: d.day, value: d.likes + d.comments }))}
          totalLabel={() => 'likes and replies in this range'}
        />
        {usage.error ? (
          <PanelError message={usage.error} onRetry={usage.reload} />
        ) : (
          <div className="flex min-w-0 flex-col gap-md">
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
                note={r2.data ? `${formatCount(r2.data.totalFiles)} files · ${R2_FREE.storageGb} GB free` : r2.error ? 'Couldn’t read R2 usage.' : !r2.loading ? 'Run supabase/upgrade-r2-media.sql to see R2 usage.' : undefined}
              />
            )}
            <Link to="/admin/usage" className="pill-outline self-start shadow-sm">
              <Icon name="database" className="text-[16px]" />
              Storage & usage
            </Link>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-md xl:grid-cols-2">
        <section aria-label="Recent activity" className="card-section min-w-0">
          <div className="flex items-center justify-between gap-sm">
            <h3 className="font-title text-title-md text-on-surface">Recent activity</h3>
            <span className="admin-eyebrow">Live</span>
          </div>
          {loading ? (
            <div className="flex flex-col gap-sm">{[0, 1, 2, 3].map((k) => <Skeleton key={k} className="h-9 w-full" />)}</div>
          ) : !a?.recent.length ? (
            <p className="font-body text-body-md text-on-surface-variant">Nothing yet.</p>
          ) : (
            <ul className="flex flex-col">
              {a.recent.map((event, index) => {
                const meta = RECENT[event.kind] ?? RECENT.post;
                const last = index === a.recent.length - 1;
                return (
                  <li key={`${event.kind}-${event.at}-${index}`} className="relative">
                    {!last && <span aria-hidden="true" className="absolute bottom-0 left-[17px] top-10 w-px bg-outline-variant" />}
                    <Link to={event.postId ? `/post/${event.postId}` : `/u/${event.handle}`} className="flex items-start gap-sm rounded-xl py-2 pr-xs hover:bg-surface-secondary/60">
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.tone}`}>
                        <Icon name={meta.icon} className="text-[17px]" />
                      </span>
                      <span className="min-w-0 flex-1 pt-0.5">
                        <span className="block truncate font-body text-body-md text-on-surface">
                          <UserName user={{ handle: event.handle, isVerified: event.isVerified }} className="font-label" badgeClassName="h-[13px] w-[13px]" /> {meta.text(event)}
                        </span>
                        <span className="block font-body text-body-sm text-on-surface-variant">{timeAgo(event.at)} · {exactTime(event.at)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label="Top content" className="card-section min-w-0">
          <div className="flex items-center justify-between gap-sm">
            <h3 className="font-title text-title-md text-on-surface">Top content</h3>
            <span className="admin-eyebrow">This range</span>
          </div>
          {loading ? (
            <div className="flex flex-col gap-sm">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-9 w-full" />)}</div>
          ) : !a?.topPosts.length ? (
            <p className="font-body text-body-md text-on-surface-variant">No posts in this range.</p>
          ) : (
            <ol className="flex flex-col gap-xs">
              {a.topPosts.map((post, index) => (
                <li key={post.id}>
                  <Link to={`/post/${post.id}`} className="flex items-center gap-sm rounded-xl p-xs hover:bg-surface-secondary/60">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-headline text-[15px] tabular-nums ${index === 0 ? 'admin-brand-gradient text-white' : 'bg-surface-secondary text-on-surface'}`}>{index + 1}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-body text-body-md text-on-surface">{post.body || `${post.type} without a caption`}</span>
                      <UserName user={{ handle: post.handle, isVerified: post.is_verified }} className="font-body text-body-sm text-on-surface-variant" badgeClassName="h-[12px] w-[12px]" />
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5 font-body text-body-sm text-on-surface-variant sm:flex-row sm:gap-sm">
                      <span className="inline-flex items-center gap-1"><Icon name="favorite" className="text-[14px] text-[#D6246E] dark:text-[#F0508A]" />{formatCount(post.likes)}</span>
                      <span className="inline-flex items-center gap-1"><Icon name="chat_bubble_outline" className="text-[14px]" />{formatCount(post.replies)}</span>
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

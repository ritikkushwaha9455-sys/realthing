import { downloadCsv } from '../../lib/csv';
import { formatCount } from '../../lib/format';
import { fetchAdminTraffic, formatBytes, type AdminAnalytics, type DateRange } from '../../services/admin';
import { Icon } from '../ui/Icon';
import { BarList, DayBars, PanelError, SectionTitle, StatTile, TwoLines } from './charts';
import { ACTIVE_NOTE, trackingNote } from './OverviewPanel';
import { useAdminQuery, type AdminQuery } from './useAdminQuery';

const PAGE_NAMES: Record<string, string> = {
  home: 'Home', login: 'Log in', signup: 'Sign up', verify: 'Email code', reset: 'Reset password', profile: 'Profiles',
  my_profile: 'My profile', post: 'Single posts', settings: 'Settings', notifications: 'Activity', guidelines: 'Guidelines',
  explore: 'Explore', reels: 'Reels', messages: 'Messages', story: 'Stories', other: 'Other pages',
};

export function AnalyticsPanel({ analytics, range, refreshKey }: { analytics: AdminQuery<AdminAnalytics>; range: DateRange; refreshKey: number }) {
  const traffic = useAdminQuery(fetchAdminTraffic, [refreshKey]);
  const a = analytics.data;
  const loading = analytics.loading && !a;
  const days = a?.days ?? [];
  const series = (pick: (d: (typeof days)[number]) => number) => days.map((d) => ({ day: d.day, value: pick(d) }));

  function exportCsv() {
    if (!a) return;
    downloadCsv(`realfeed-analytics-${a.from}-to-${a.to}.csv`, [
      ['Day', 'New users', 'Active people', 'Weekly active', 'Monthly active', 'Posts', 'Reels', 'Stories', 'Comments', 'Likes', 'Messages', 'Files added (bytes)'],
      ...days.map((d) => [d.day, d.newUsers, d.active, d.wau, d.mau, d.posts, d.reels, d.stories, d.comments, d.likes, d.messages, d.storageBytes]),
    ]);
  }

  return (
    <div className="flex flex-col gap-lg">
      {analytics.error && <PanelError message={analytics.error} onRetry={analytics.reload} />}
      <SectionTitle
        note={ACTIVE_NOTE}
        action={
          <button type="button" onClick={exportCsv} disabled={!a} className="pill-outline">
            <Icon name="download" className="text-[16px]" />
            Export CSV
          </button>
        }
      >
        In this range
      </SectionTitle>
      <div className="grid grid-cols-2 gap-sm md:grid-cols-4 md:gap-md">
        <StatTile loading={loading} icon="person_add" label="New users" value={a?.range.newUsers} />
        <StatTile loading={loading} icon="activity" label="Active people" value={a?.range.active} />
        <StatTile loading={loading} icon="article" label="Posts" value={a?.range.posts} />
        <StatTile loading={loading} icon="movie" label="Reels" value={a?.range.reels} />
        <StatTile loading={loading} icon="stories" label="Stories" value={a?.totals.storiesInRange} />
        <StatTile loading={loading} icon="chat_bubble_outline" label="Comments" value={a?.range.comments} />
        <StatTile loading={loading} icon="favorite" label="Likes" value={a?.range.likes} />
        <StatTile loading={loading} icon="messages" label="Messages" value={a?.totals.messagesInRange} />
      </div>
      {trackingNote(a) && <p className="-mt-sm font-body text-body-sm text-on-surface-variant">{trackingNote(a)}</p>}

      <SectionTitle>People</SectionTitle>
      <div className="grid grid-cols-1 gap-md md:grid-cols-2">
        <DayBars loading={loading} title="Daily new users" data={series((d) => d.newUsers)} />
        <DayBars loading={loading} title="Daily active people" data={series((d) => d.active)} totalLabel={() => `${formatCount(a?.range.active ?? 0)} different people`} />
      </div>
      <TwoLines
        loading={loading}
        title="Weekly and monthly active people"
        names={['Weekly active', 'Monthly active']}
        data={days.map((d) => ({ day: d.day, a: d.wau, b: d.mau }))}
        note="Each point counts different people active in the 7 or 30 days up to that day."
      />

      <SectionTitle>Content and engagement</SectionTitle>
      <div className="grid grid-cols-1 gap-md md:grid-cols-2 xl:grid-cols-3">
        <DayBars loading={loading} title="Posts created" data={series((d) => d.posts)} />
        <DayBars loading={loading} title="Reels uploaded" data={series((d) => d.reels)} />
        <DayBars
          loading={loading}
          title="Story uploads"
          data={series((d) => d.stories ?? 0)}
          unavailable={a && days[0]?.stories === null ? 'Stories are not set up on this database.' : undefined}
        />
        <DayBars loading={loading} title="Engagement (likes + replies)" data={series((d) => d.likes + d.comments)} />
        <DayBars
          loading={loading}
          title="Messages sent"
          data={series((d) => d.messages ?? 0)}
          unavailable={a && days[0]?.messages === null ? 'Messages are not set up on this database.' : undefined}
        />
        <DayBars
          loading={loading}
          title="Files added (storage growth)"
          data={series((d) => d.storageBytes ?? 0)}
          format={formatBytes}
          unavailable={a && days[0]?.storageBytes === null ? 'Historical data unavailable.' : undefined}
          note="Size of files uploaded each day that are still stored."
        />
      </div>

      <SectionTitle note="Last 7 days · counted anonymously (one browser per page per day)">Visitors</SectionTitle>
      {traffic.error ? (
        <PanelError message={traffic.error} onRetry={traffic.reload} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-sm md:grid-cols-4 md:gap-md">
            <StatTile loading={traffic.loading && !traffic.data} icon="visibility" label="Visitors today" value={traffic.data?.visitorsToday} />
            <StatTile loading={traffic.loading && !traffic.data} icon="visibility" label="Visitors · 7 days" value={traffic.data?.visitors7d} />
            <StatTile loading={traffic.loading && !traffic.data} icon="ads_click" label="Page visits · 7 days" value={traffic.data?.visits7d} />
            <StatTile loading={traffic.loading && !traffic.data} icon="badge" label="Signed-in visitors" value={traffic.data?.signedIn7d} />
          </div>
          <div className="grid grid-cols-1 gap-md xl:grid-cols-3">
            <BarList loading={traffic.loading && !traffic.data} title="Most visited pages" items={(traffic.data?.topPages ?? []).map((p) => ({ label: PAGE_NAMES[p.name] ?? p.name, value: p.count }))} empty="No visits counted yet." />
            <BarList loading={traffic.loading && !traffic.data} title="Where visitors come from" items={(traffic.data?.sources ?? []).map((s) => ({ label: s.name === 'direct' ? 'Direct / link' : s.name, value: s.count }))} empty="No visits counted yet." />
            <BarList
              loading={traffic.loading && !traffic.data}
              title="Devices"
              items={[
                { label: 'Phone', value: traffic.data?.devices.mobile ?? 0, icon: 'smartphone' },
                { label: 'Computer', value: traffic.data?.devices.desktop ?? 0, icon: 'devices' },
                { label: 'Tablet', value: traffic.data?.devices.tablet ?? 0, icon: 'devices' },
              ].filter((item) => item.value > 0)}
              empty="No visits counted yet."
            />
          </div>
        </>
      )}
      <p className="font-body text-body-sm text-on-surface-variant">Range: {range.from} to {range.to}.</p>
    </div>
  );
}

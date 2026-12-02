import { formatCount } from '../../lib/format';
import type { AdminAnalytics } from '../../services/admin';
import { Icon } from '../ui/Icon';
import { DayBars, PanelError, StatTile } from './charts';
import type { AdminQuery } from './useAdminQuery';

/** Counts only. Message text and photos stay private: admins can't read chats here. */
export function MessagesPanel({ analytics }: { analytics: AdminQuery<AdminAnalytics> }) {
  const a = analytics.data;
  const t = a?.totals;
  const loading = analytics.loading && !a;
  const missing = Boolean(a && t?.messages === null);
  return (
    <div className="flex flex-col gap-md">
      {analytics.error && <PanelError message={analytics.error} onRetry={analytics.reload} />}
      <p className="card flex items-start gap-sm p-md font-body text-body-md text-on-surface">
        <Icon name="lock" className="mt-0.5 text-[18px] text-on-surface-variant" />
        Only totals are shown. Message text and photos are private — they are not readable from the dashboard.
      </p>
      {missing ? (
        <PanelError message="Messages are not set up on this database. Run supabase/upgrade-messages.sql." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-sm md:grid-cols-3 md:gap-md">
            <StatTile loading={loading} icon="messages" label="Messages (all time)" value={t?.messages} />
            <StatTile loading={loading} icon="group" label="Conversations" value={t?.conversations} />
            <StatTile loading={loading} icon="image" label="Photos sent" value={t?.messagesWithPhotos} />
            <StatTile loading={loading} icon="messages" label="Messages in this range" value={t?.messagesInRange} />
            <StatTile loading={loading} icon="activity" label="People chatting in this range" value={t?.chattersInRange} />
            <StatTile
              loading={loading}
              icon="insights"
              label="Average per day"
              value={a && t?.messagesInRange !== null ? formatCount(Math.round(((t?.messagesInRange ?? 0) / Math.max(1, a.days.length)) * 10) / 10) : null}
            />
          </div>
          <DayBars loading={loading} title="Messages sent per day" data={(a?.days ?? []).map((d) => ({ day: d.day, value: d.messages ?? 0 }))} />
        </>
      )}
    </div>
  );
}

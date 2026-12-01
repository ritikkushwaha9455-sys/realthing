import { useEffect, useState } from 'react';
import { formatCount, timeAgo } from '../../lib/format';
import { exactTime, fetchAdminStats, fetchAdminUsers, type AdminStats, type AdminUser, type DayCount } from '../../services/admin';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { LoadingCard, StatusCard } from '../ui/StatusCard';
import { SignInBadges } from './SignInBadges';

const TYPE_LABELS: [string, string, string][] = [
  ['thought', 'Thoughts', 'chat_bubble_outline'],
  ['photo', 'Photos', 'photo_library'],
  ['reel', 'Reels', 'movie'],
  ['song', 'Songs', 'music_note'],
  ['poll', 'Polls', 'ballot'],
];

function StatCard({ icon, label, value, note, highlight }: { icon: string; label: string; value: number; note?: string; highlight?: boolean }) {
  return (
    <div className={`card flex flex-col gap-xs p-md ${highlight ? 'border-accent' : ''}`}>
      <span className="inline-flex items-center gap-xs font-body text-body-sm text-on-surface-variant">
        <Icon name={icon} className={`text-[18px] ${highlight ? 'text-accent' : ''}`} />
        {label}
      </span>
      <span className={`font-headline text-headline-md tabular-nums ${highlight ? 'text-accent' : 'text-on-surface'}`}>{formatCount(value)}</span>
      {note && <span className="font-body text-body-sm text-on-surface-variant">{note}</span>}
    </div>
  );
}

function DayChart({ title, data, unit }: { title: string; data: DayCount[]; unit: [string, string] }) {
  const max = Math.max(1, ...data.map((item) => item.count));
  const total = data.reduce((sum, item) => sum + item.count, 0);
  return (
    <section aria-label={title} className="card-section">
      <div className="flex items-baseline justify-between gap-md">
        <h2 className="font-title text-title-lg text-on-surface">{title}</h2>
        <span className="font-body text-body-sm text-on-surface-variant">
          {formatCount(total)} {total === 1 ? unit[0] : unit[1]} in 14 days
        </span>
      </div>
      <div className="flex h-40 items-end gap-1" role="img" aria-label={`${title}: ${data.map((d) => `${d.day} ${d.count}`).join(', ')}`}>
        {data.map((item, index) => {
          const isToday = index === data.length - 1;
          return (
            <div key={item.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${item.day}: ${item.count}`}>
              <span className="font-label text-label-sm tabular-nums text-on-surface-variant">{item.count || ''}</span>
              <div
                className={`w-full rounded-t-sm ${isToday ? 'bg-brand-crimson' : 'bg-brand-pink'}`}
                style={{ height: `${Math.max(item.count ? 6 : 2, (item.count / max) * 100)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex justify-between font-body text-body-sm text-on-surface-variant">
        <span>{new Date(data[0]?.day ?? Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
        <span className="font-label text-accent">Today</span>
      </div>
    </section>
  );
}

function PeopleList({ title, people, timeOf, emptyText }: { title: string; people: AdminUser[]; timeOf: (user: AdminUser) => string | null; emptyText: string }) {
  return (
    <section aria-label={title} className="card-section">
      <h2 className="font-title text-title-lg text-on-surface">{title}</h2>
      {people.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-variant">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-outline-variant">
          {people.map((person) => {
            const when = timeOf(person);
            return (
              <li key={person.id} className="flex items-center gap-sm py-sm">
                <Avatar name={person.displayName} url={person.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-label text-label-lg text-on-surface">{person.displayName}</p>
                  <p className="truncate font-body text-body-sm text-on-surface-variant">@{person.handle}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <SignInBadges providers={person.providers} />
                  <span className="font-body text-body-sm text-on-surface-variant" title={when ? exactTime(when) : undefined}>
                    {when ? timeAgo(when) : 'never'}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function OverviewPanel({ refreshKey, onOpenReports }: { refreshKey: number; onOpenReports: () => void }) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recentLogins, setRecentLogins] = useState<AdminUser[]>([]);
  const [newest, setNewest] = useState<AdminUser[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let active = true;
    setStatus('loading');
    Promise.all([fetchAdminStats(), fetchAdminUsers({ limit: 8 }), fetchAdminUsers({ order: 'newest', limit: 5 })])
      .then(([nextStats, logins, joined]) => {
        if (!active) return;
        setStats(nextStats);
        setRecentLogins(logins.filter((user) => user.lastSignInAt));
        setNewest(joined);
        setStatus('ready');
      })
      .catch((error) => {
        console.error('Could not load the dashboard', error);
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (status === 'loading') return <LoadingCard label="Loading the numbers…" />;
  if (status === 'error' || !stats) {
    return (
      <StatusCard
        icon="cloud_off"
        title="The dashboard didn’t load."
        text="If this is the first time, run supabase/upgrade-admin-dashboard.sql in the Supabase SQL Editor. Otherwise check your connection and refresh."
      />
    );
  }

  const signInTotal = Math.max(1, stats.googleUsers + stats.emailUsers);
  const googleShare = Math.round((stats.googleUsers / signInTotal) * 100);
  const maxType = Math.max(1, ...TYPE_LABELS.map(([type]) => stats.postsByType[type] ?? 0));

  return (
    <div className="flex flex-col gap-lg">
      <div className="grid grid-cols-2 gap-md md:grid-cols-3">
        <StatCard icon="group" label="Members" value={stats.usersTotal} note={`+${formatCount(stats.usersToday)} today · +${formatCount(stats.users7d)} this week`} />
        <StatCard icon="login" label="Logged in today" value={stats.loginsToday} note={`${formatCount(stats.active7d)} active this week`} />
        <StatCard icon="edit_note" label="Posts" value={stats.postsTotal} note={`+${formatCount(stats.postsToday)} today`} />
        <StatCard icon="favorite" label="Likes" value={stats.likesTotal} />
        <StatCard icon="chat_bubble_outline" label="Replies" value={stats.commentsTotal} />
        <button type="button" onClick={onOpenReports} className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl">
          <StatCard icon="flag" label="Open reports" value={stats.reportsOpen} note={stats.reportsOpen ? 'Tap to review' : 'All clear'} highlight={stats.reportsOpen > 0} />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-lg xl:grid-cols-2">
        <DayChart title="New members" data={stats.signupsByDay} unit={['member', 'members']} />
        <DayChart title="New posts" data={stats.postsByDay} unit={['post', 'posts']} />
      </div>

      <div className="grid grid-cols-1 gap-lg xl:grid-cols-2">
        <section aria-label="How people sign in" className="card-section">
          <h2 className="font-title text-title-lg text-on-surface">How people sign in</h2>
          <div className="flex h-3 overflow-hidden rounded-full bg-surface-secondary" role="img" aria-label={`Google ${stats.googleUsers}, Email ${stats.emailUsers}`}>
            <div className="bg-brand-lime" style={{ width: `${googleShare}%` }} />
            <div className="flex-1 bg-brand-pink" />
          </div>
          <div className="flex flex-wrap justify-between gap-sm font-body text-body-md">
            <span className="inline-flex items-center gap-xs"><span className="h-3 w-3 rounded-full bg-brand-lime" />Google · <strong className="font-label">{formatCount(stats.googleUsers)}</strong></span>
            <span className="inline-flex items-center gap-xs"><span className="h-3 w-3 rounded-full bg-brand-pink" />Email · <strong className="font-label">{formatCount(stats.emailUsers)}</strong></span>
          </div>
          <p className="font-body text-body-sm text-on-surface-variant">
            {formatCount(stats.unconfirmed)} haven’t confirmed their email yet · {formatCount(stats.paused)} paused
          </p>
        </section>

        <section aria-label="Posts by type" className="card-section">
          <h2 className="font-title text-title-lg text-on-surface">Posts by type</h2>
          <ul className="flex flex-col gap-sm">
            {TYPE_LABELS.map(([type, label, icon]) => {
              const value = stats.postsByType[type] ?? 0;
              return (
                <li key={type} className="flex items-center gap-sm">
                  <Icon name={icon} className="text-[18px] text-on-surface-variant" />
                  <span className="w-20 shrink-0 font-body text-body-md text-on-surface">{label}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-secondary">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(value / maxType) * 100}%` }} />
                  </div>
                  <span className="w-10 text-right font-label text-label-lg tabular-nums text-on-surface">{formatCount(value)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-lg xl:grid-cols-2">
        <PeopleList title="Recent logins" people={recentLogins} timeOf={(user) => user.lastSignInAt} emptyText="No one has logged in yet." />
        <PeopleList title="Newest members" people={newest} timeOf={(user) => user.createdAt} emptyText="No members yet." />
      </div>

      <p className="font-body text-body-sm text-on-surface-variant">Times are shown in your time zone ({stats.timezone}).</p>
    </div>
  );
}

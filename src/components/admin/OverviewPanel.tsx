import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatCount, timeAgo } from '../../lib/format';
import {
  exactTime,
  fetchAdminStats,
  fetchAdminTraffic,
  fetchAdminUsers,
  type AdminStats,
  type AdminTraffic,
  type AdminUser,
  type DayCount,
} from '../../services/admin';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { LoadingCard, StatusCard } from '../ui/StatusCard';
import { SignInBadges } from './SignInBadges';

const CONTENT_TYPES: [string, string, string][] = [
  ['photo', 'Photos', 'photo_library'],
  ['reel', 'Reels (videos)', 'movie'],
  ['song', 'Songs', 'music_note'],
  ['thought', 'Thoughts', 'chat_bubble_outline'],
  ['poll', 'Polls', 'ballot'],
];

const PAGE_NAMES: Record<string, string> = {
  home: 'Home feed',
  login: 'Log in',
  signup: 'Sign up',
  verify: 'Email code',
  reset: 'Reset password',
  profile: 'Profiles',
  my_profile: 'My profile',
  post: 'Single posts',
  settings: 'Settings',
  notifications: 'Activity',
  guidelines: 'Guidelines',
  other: 'Other pages',
};

const FREE_STORAGE_BYTES = 1024 ** 3; // Supabase free plan: 1 GB of files

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function SectionTitle({ children, note }: { children: string; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-sm pt-sm">
      <h2 className="font-title text-title-lg text-on-surface">{children}</h2>
      {note && <span className="font-body text-body-sm text-on-surface-variant">{note}</span>}
    </div>
  );
}

function StatCard({ icon, label, value, note, highlight, big }: { icon: string; label: string; value: string | number; note?: string; highlight?: boolean; big?: boolean }) {
  return (
    <div className={`card flex h-full flex-col gap-xs p-md ${highlight ? 'border-accent' : ''} ${big ? 'bg-brand-pink' : ''}`}>
      <span className={`inline-flex items-center gap-xs font-body text-body-sm ${big ? 'text-on-brand-pink-muted' : 'text-on-surface-variant'}`}>
        <Icon name={icon} className={`text-[18px] ${highlight ? 'text-accent' : ''}`} />
        {label}
      </span>
      <span className={`font-headline tabular-nums ${big ? 'text-headline-lg-mobile md:text-headline-lg' : 'text-headline-md'} ${highlight ? 'text-accent' : 'text-on-surface'}`}>
        {typeof value === 'number' ? formatCount(value) : value}
      </span>
      {note && <span className={`font-body text-body-sm ${big ? 'text-on-brand-pink-muted' : 'text-on-surface-variant'}`}>{note}</span>}
    </div>
  );
}

function DayChart({ title, data, unit }: { title: string; data: DayCount[]; unit: [string, string] }) {
  const max = Math.max(1, ...data.map((item) => item.count));
  const total = data.reduce((sum, item) => sum + item.count, 0);
  return (
    <section aria-label={title} className="card-section">
      <div className="flex items-baseline justify-between gap-md">
        <h3 className="font-title text-title-md text-on-surface">{title}</h3>
        <span className="font-body text-body-sm text-on-surface-variant">
          {formatCount(total)} {total === 1 ? unit[0] : unit[1]}
        </span>
      </div>
      <div className="flex h-36 items-end gap-1" role="img" aria-label={`${title}, last 14 days: ${data.map((d) => `${d.day} ${d.count}`).join(', ')}`}>
        {data.map((item, index) => (
          <div key={item.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${item.day}: ${item.count}`}>
            <span className="font-label text-label-sm tabular-nums text-on-surface-variant">{item.count || ''}</span>
            <div
              className={`w-full rounded-t-sm ${index === data.length - 1 ? 'bg-primary' : 'bg-outline'}`}
              style={{ height: `${Math.max(item.count ? 6 : 2, (item.count / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between font-body text-body-sm text-on-surface-variant">
        <span>{data[0] ? new Date(data[0].day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}</span>
        <span className="font-label text-on-surface">Today</span>
      </div>
    </section>
  );
}

function BarList({ title, items, empty }: { title: string; items: { label: string; value: number; icon?: string }[]; empty: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <section aria-label={title} className="card-section">
      <h3 className="font-title text-title-md text-on-surface">{title}</h3>
      {items.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-variant">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-sm">
          {items.map((item) => (
            <li key={item.label} className="flex items-center gap-sm">
              {item.icon && <Icon name={item.icon} className="text-[18px] text-on-surface-variant" />}
              <span className="w-28 shrink-0 truncate font-body text-body-md text-on-surface" title={item.label}>
                {item.label}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-secondary">
                <div className="h-full rounded-full bg-primary" style={{ width: `${(item.value / max) * 100}%` }} />
              </div>
              <span className="w-10 text-right font-label text-label-lg tabular-nums text-on-surface">{formatCount(item.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SplitBar({ title, parts, note }: { title: string; parts: { label: string; value: number; color: string }[]; note?: string }) {
  const total = Math.max(1, parts.reduce((sum, part) => sum + part.value, 0));
  return (
    <section aria-label={title} className="card-section">
      <h3 className="font-title text-title-md text-on-surface">{title}</h3>
      <div className="flex h-3 overflow-hidden rounded-full bg-surface-secondary" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
        {parts.map((part) => (
          <div key={part.label} className={part.color} style={{ width: `${(part.value / total) * 100}%` }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-lg gap-y-xs font-body text-body-md">
        {parts.map((part) => (
          <span key={part.label} className="inline-flex items-center gap-xs">
            <span className={`h-3 w-3 rounded-full ${part.color}`} />
            {part.label} · <strong className="font-label">{formatCount(part.value)}</strong>
            <span className="text-on-surface-variant">({Math.round((part.value / total) * 100)}%)</span>
          </span>
        ))}
      </div>
      {note && <p className="font-body text-body-sm text-on-surface-variant">{note}</p>}
    </section>
  );
}

function PeopleList({ title, people, timeOf, empty }: { title: string; people: AdminUser[]; timeOf: (user: AdminUser) => string | null; empty: string }) {
  return (
    <section aria-label={title} className="card-section">
      <h3 className="font-title text-title-md text-on-surface">{title}</h3>
      {people.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-variant">{empty}</p>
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
  const [traffic, setTraffic] = useState<AdminTraffic | null>(null);
  const [recentLogins, setRecentLogins] = useState<AdminUser[]>([]);
  const [newest, setNewest] = useState<AdminUser[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let active = true;
    setStatus('loading');
    Promise.all([fetchAdminStats(), fetchAdminTraffic(), fetchAdminUsers({ limit: 8 }), fetchAdminUsers({ order: 'newest', limit: 6 })])
      .then(([nextStats, nextTraffic, logins, joined]) => {
        if (!active) return;
        setStats(nextStats);
        setTraffic(nextTraffic);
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
  if (status === 'error' || !stats || !traffic) {
    return (
      <StatusCard
        icon="cloud_off"
        title="The dashboard didn’t load."
        text="If this is the first time, run supabase/upgrade-admin-dashboard.sql in the Supabase SQL Editor. Otherwise check your connection and press Refresh."
      />
    );
  }

  const storage =
    stats.storageBytes === null ? '—' : formatBytes(stats.storageBytes);
  const storageNote =
    stats.storageBytes === null ? 'Not available' : `${Math.min(100, Math.round((stats.storageBytes / FREE_STORAGE_BYTES) * 100))}% of the 1 GB free plan`;

  return (
    <div className="flex flex-col gap-lg">
      {/* Today */}
      <SectionTitle note={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}>Today</SectionTitle>
      <div className="grid grid-cols-2 gap-md lg:grid-cols-4">
        <StatCard big icon="visibility" label="Visitors" value={traffic.visitorsToday} note={`${formatCount(traffic.visitsToday)} page visits`} />
        <StatCard big icon="person_add" label="New members" value={stats.usersToday} />
        <StatCard big icon="login" label="Logged in" value={stats.loginsToday} />
        <StatCard big icon="edit_note" label="New posts" value={stats.postsToday} />
      </div>

      {/* Totals */}
      <SectionTitle>All time</SectionTitle>
      <div className="grid grid-cols-2 gap-md md:grid-cols-3 xl:grid-cols-4">
        <StatCard icon="group" label="Members" value={stats.usersTotal} note={`+${formatCount(stats.users7d)} this week · ${formatCount(stats.active7d)} active`} />
        <StatCard icon="article" label="Posts" value={stats.postsTotal} />
        <StatCard icon="favorite" label="Likes" value={stats.likesTotal} />
        <StatCard icon="chat_bubble_outline" label="Replies" value={stats.commentsTotal} />
        <StatCard icon="bookmark" label="Saves" value={stats.savesTotal} />
        <StatCard icon="diversity_3" label="Follows" value={stats.followsTotal} note={stats.requestsPending ? `${formatCount(stats.requestsPending)} requests waiting` : undefined} />
        <StatCard icon="how_to_vote" label="Poll votes" value={stats.votesTotal} />
        <StatCard icon="cloud" label="Files stored" value={storage} note={storageNote} />
      </div>
      <button
        type="button"
        onClick={onOpenReports}
        className={`card flex items-center justify-between gap-md p-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${stats.reportsOpen ? 'border-accent' : ''}`}
      >
        <span className="inline-flex items-center gap-sm font-body text-body-md text-on-surface">
          <Icon name="flag" className={`text-[20px] ${stats.reportsOpen ? 'text-accent' : 'text-on-surface-variant'}`} />
          <span>
            <strong className={`font-label text-label-lg ${stats.reportsOpen ? 'text-accent' : ''}`}>{formatCount(stats.reportsOpen)} open reports</strong>
            <span className="block font-body text-body-sm text-on-surface-variant">{stats.reportsOpen ? 'Posts people flagged, waiting for you' : 'Nothing to review'}</span>
          </span>
        </span>
        <Icon name="chevron_right" className="text-[22px] text-on-surface-variant" />
      </button>

      {/* Content */}
      <SectionTitle>Content</SectionTitle>
      <div className="grid grid-cols-2 gap-md md:grid-cols-3 xl:grid-cols-5">
        {CONTENT_TYPES.map(([type, label, icon]) => (
          <StatCard key={type} icon={icon} label={label} value={stats.postsByType[type] ?? 0} />
        ))}
      </div>

      {/* Trends */}
      <SectionTitle note="Last 14 days">Trends</SectionTitle>
      <div className="grid grid-cols-1 gap-lg md:grid-cols-2 xl:grid-cols-3">
        <DayChart title="Visitors" data={traffic.visitorsByDay} unit={['visit', 'visits']} />
        <DayChart title="New members" data={stats.signupsByDay} unit={['member', 'members']} />
        <DayChart title="New posts" data={stats.postsByDay} unit={['post', 'posts']} />
      </div>

      {/* Visitors */}
      <SectionTitle
        note={traffic.trackingSince ? `Last 7 days · counting since ${new Date(traffic.trackingSince).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : 'Counting starts after this update goes live'}
      >
        Visitors
      </SectionTitle>
      <div className="grid grid-cols-2 gap-md lg:grid-cols-4">
        <StatCard icon="visibility" label="Visitors this week" value={traffic.visitors7d} />
        <StatCard icon="ads_click" label="Page visits this week" value={traffic.visits7d} />
        <StatCard icon="badge" label="Logged-in visitors" value={traffic.signedIn7d} />
        <StatCard icon="person_off" label="Guests (not logged in)" value={Math.max(0, traffic.visitors7d - traffic.signedIn7d)} />
      </div>
      <div className="grid grid-cols-1 gap-lg xl:grid-cols-3">
        <BarList title="Most visited pages" items={traffic.topPages.map((p) => ({ label: PAGE_NAMES[p.name] ?? p.name, value: p.count }))} empty="No visits counted yet." />
        <BarList
          title="Where visitors come from"
          items={traffic.sources.map((s) => ({ label: s.name === 'direct' ? 'Direct / link' : s.name, value: s.count }))}
          empty="No visits counted yet."
        />
        <SplitBar
          title="Devices"
          parts={[
            { label: 'Phone', value: traffic.devices.mobile ?? 0, color: 'bg-primary' },
            { label: 'Computer', value: traffic.devices.desktop ?? 0, color: 'bg-on-surface-variant' },
            { label: 'Tablet', value: traffic.devices.tablet ?? 0, color: 'bg-outline' },
          ]}
        />
      </div>

      {/* People */}
      <SectionTitle>People</SectionTitle>
      <div className="grid grid-cols-1 gap-lg xl:grid-cols-2">
        <SplitBar
          title="How people sign in"
          parts={[
            { label: 'Google', value: stats.googleUsers, color: 'bg-primary' },
            { label: 'Email', value: stats.emailUsers, color: 'bg-outline' },
          ]}
          note={`${formatCount(stats.unconfirmed)} haven’t confirmed their email · ${formatCount(stats.paused)} paused`}
        />
        <section aria-label="Most active members" className="card-section">
          <h3 className="font-title text-title-md text-on-surface">Most active members</h3>
          {stats.activeMembers.length === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant">No posts in the last 30 days.</p>
          ) : (
            <ul className="divide-y divide-outline-variant">
              {stats.activeMembers.map((member) => (
                <li key={member.handle}>
                  <Link to={`/u/${member.handle}`} className="flex items-center gap-sm py-sm hover:underline">
                    <Avatar name={member.display_name} url={member.avatar_url} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-label text-label-lg text-on-surface">{member.display_name}</span>
                      <span className="block truncate font-body text-body-sm text-on-surface-variant">@{member.handle}</span>
                    </span>
                    <span className="font-body text-body-sm text-on-surface-variant">
                      {formatCount(member.posts)} {member.posts === 1 ? 'post' : 'posts'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <PeopleList title="Recent logins" people={recentLogins} timeOf={(user) => user.lastSignInAt} empty="No one has logged in yet." />
        <PeopleList title="Newest members" people={newest} timeOf={(user) => user.createdAt} empty="No members yet." />
      </div>

      {/* Top posts */}
      <SectionTitle note="Last 30 days">Top posts</SectionTitle>
      <section aria-label="Top posts" className="card-section">
        {stats.topPosts.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No posts in the last 30 days.</p>
        ) : (
          <ol className="divide-y divide-outline-variant">
            {stats.topPosts.map((post, index) => (
              <li key={post.id}>
                <Link to={`/post/${post.id}`} className="flex items-start gap-md py-sm hover:underline">
                  <span className="font-headline text-title-lg tabular-nums text-accent">{index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-body text-body-md text-on-surface">{post.body || `${post.type.charAt(0).toUpperCase()}${post.type.slice(1)} without a caption`}</span>
                    <span className="block font-body text-body-sm text-on-surface-variant">
                      {post.display_name} · {post.type}
                    </span>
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

      <p className="font-body text-body-sm text-on-surface-variant">
        Times are shown in your time zone ({stats.timezone}). Visitors are counted anonymously: one browser per page per day, no names or IP addresses.
      </p>
    </div>
  );
}

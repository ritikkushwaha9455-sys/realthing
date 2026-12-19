import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { RANGE_LABELS, addDays, localDay, type DateRange, type RangeKey } from '../../services/admin';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

export type AdminSection =
  | 'overview' | 'analytics' | 'users' | 'posts' | 'reels' | 'stories' | 'comments'
  | 'messages' | 'notifications' | 'follows' | 'usage' | 'reports' | 'verification' | 'history' | 'settings';

interface NavItem {
  id: AdminSection;
  label: string;
  icon: string;
}

export const ADMIN_NAV: { group: string | null; items: NavItem[] }[] = [
  { group: null, items: [{ id: 'overview', label: 'Overview', icon: 'dashboard' }, { id: 'analytics', label: 'Analytics', icon: 'insights' }] },
  {
    group: 'Content',
    items: [
      { id: 'posts', label: 'Posts', icon: 'article' },
      { id: 'reels', label: 'Reels', icon: 'movie' },
      { id: 'stories', label: 'Stories', icon: 'stories' },
      { id: 'comments', label: 'Comments', icon: 'chat_bubble_outline' },
      { id: 'notifications', label: 'Notifications', icon: 'notifications' },
      { id: 'messages', label: 'Messages overview', icon: 'messages' },
    ],
  },
  {
    group: 'People',
    items: [
      { id: 'users', label: 'Users', icon: 'group' },
      { id: 'follows', label: 'Follows', icon: 'person_add' },
    ],
  },
  {
    group: 'Moderation',
    items: [
      { id: 'reports', label: 'Reports', icon: 'flag' },
      { id: 'verification', label: 'Verification', icon: 'verified_user' },
      { id: 'history', label: 'History', icon: 'schedule' },
    ],
  },
  {
    group: 'System',
    items: [
      { id: 'usage', label: 'Storage & usage', icon: 'database' },
      { id: 'settings', label: 'Settings', icon: 'settings' },
    ],
  },
];

export const ADMIN_TITLES = Object.fromEntries(ADMIN_NAV.flatMap((group) => group.items.map((item) => [item.id, item.label]))) as Record<AdminSection, string>;
export const RANGED_SECTIONS: AdminSection[] = ['overview', 'analytics', 'posts', 'reels', 'comments', 'messages'];

interface AdminShellProps {
  section: AdminSection;
  /** Replaces the section name as the page heading (e.g. on one person's page). */
  title?: string;
  range: DateRange;
  onRangeChange: (next: DateRange) => void;
  onRefresh: () => void;
  refreshing: boolean;
  updatedAt: Date;
  badges: Partial<Record<AdminSection, number>>;
  children: ReactNode;
}

function Nav({ section, badges, onNavigate }: { section: AdminSection; badges: AdminShellProps['badges']; onNavigate?: () => void }) {
  return (
    <nav aria-label="Admin sections" className="flex flex-col gap-sm">
      {ADMIN_NAV.map((group) => (
        <div key={group.group ?? 'main'} className="flex flex-col gap-0.5">
          {group.group && <p className="px-sm pb-1 font-label text-[11px] uppercase tracking-[0.1em] text-white/55">{group.group}</p>}
          {group.items.map((item) => {
            const count = badges[item.id] ?? 0;
            const active = section === item.id;
            return (
              <NavLink
                key={item.id}
                to={item.id === 'overview' ? '/admin/dashboard' : `/admin/${item.id}`}
                end
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={`group flex items-center gap-sm rounded-xl px-sm py-1.5 font-body text-body-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 ${
                  active ? 'bg-white/[0.14] font-label text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]' : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${active ? 'admin-brand-gradient text-white shadow-sm' : 'text-white/80'}`}>
                  <Icon name={item.icon} className="text-[16px]" />
                </span>
                <span className="flex-1 truncate">{item.label}</span>
                {count > 0 && (
                  <span className="min-w-[22px] rounded-full bg-[#FF4D8D] px-1.5 py-0.5 text-center font-label text-[11px] leading-none text-white" aria-label={`${count} waiting`}>
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function BrandMark({ className = 'h-9 w-9 text-[17px]' }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`admin-brand-gradient flex shrink-0 items-center justify-center rounded-xl font-headline text-white shadow-[0_6px_16px_-6px_rgba(214,41,118,0.6)] ${className}`}>R</span>
  );
}

/** The dark violet side panel: brand, sections and the signed-in admin. */
function Sidebar({ section, badges, onNavigate, onSignOut, onClose }: {
  section: AdminSection; badges: AdminShellProps['badges']; onNavigate?: () => void; onSignOut: () => void; onClose?: () => void;
}) {
  const { profile, user } = useAuth();
  return (
    <div className="flex h-full w-full flex-col gap-md overflow-y-auto bg-[linear-gradient(180deg,#2B1B6E_0%,#22165A_45%,#170F3E_100%)] p-md text-white dark:bg-[linear-gradient(180deg,#1C1248_0%,#150E38_50%,#0D0824_100%)]">
      <div className="flex items-center gap-sm">
        <Link to="/admin/dashboard" onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-sm rounded-2xl bg-white/[0.06] p-sm ring-1 ring-white/10 transition-colors hover:bg-white/[0.1]">
          <BrandMark />
          <span className="min-w-0">
            <span className="block truncate font-headline text-title-md text-white">Realfeed</span>
            <span className="block truncate font-body text-body-sm text-white/65">Admin console</span>
          </span>
        </Link>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close admin menu" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white">
            <Icon name="close" className="text-[22px]" />
          </button>
        )}
      </div>

      <Nav section={section} badges={badges} onNavigate={onNavigate} />

      <div className="mt-auto flex flex-col gap-sm">
        <Link to="/" className="flex items-center gap-sm rounded-xl px-sm py-1.5 font-body text-body-md text-white/75 hover:bg-white/[0.08] hover:text-white">
          <span className="flex h-6 w-6 items-center justify-center"><Icon name="home" className="text-[16px]" /></span>
          Back to Realfeed
        </Link>
        <div className="flex items-center gap-sm rounded-2xl bg-white/[0.07] p-sm ring-1 ring-white/10">
          <Avatar name={profile?.displayName ?? user?.email ?? 'Admin'} url={profile?.avatarUrl ?? null} className="h-10 w-10 shrink-0 ring-2 ring-white/20" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-label text-label-lg text-white">{profile?.displayName ?? 'Admin'}</span>
            <span className="flex items-center gap-1 truncate font-body text-body-sm text-white/65">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#4ADE80]" aria-hidden="true" />
              Admin · online
            </span>
          </span>
          <button type="button" onClick={onSignOut} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/10 hover:text-white" aria-label="Sign out" title="Sign out">
            <Icon name="logout" className="text-[18px]" />
          </button>
        </div>
      </div>
    </div>
  );
}

function RangeControl({ range, onChange }: { range: DateRange; onChange: (next: DateRange) => void }) {
  const today = localDay();
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  useEffect(() => {
    setFrom(range.from);
    setTo(range.to);
  }, [range.from, range.to]);

  function pick(key: RangeKey) {
    if (key === 'custom') {
      onChange({ key: 'custom', from: range.from, to: range.to });
      return;
    }
    const span = key === 'today' ? 0 : key === '30d' ? 29 : key === '90d' ? 89 : 6;
    onChange({ key, from: addDays(today, -span), to: today });
  }

  function apply(event: FormEvent) {
    event.preventDefault();
    if (!from || !to) return;
    let start = from;
    let end = to > today ? today : to;
    if (start > end) [start, end] = [end, start];
    if (addDays(start, 365) < end) start = addDays(end, -365);
    onChange({ key: 'custom', from: start, to: end });
  }

  return (
    <div className="flex flex-wrap items-center gap-xs">
      <div role="group" aria-label="Date range" className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface p-1 shadow-sm ring-1 ring-outline-variant">
        {(Object.keys(RANGE_LABELS) as RangeKey[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => pick(key)}
            aria-pressed={range.key === key}
            className="min-h-[32px] shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 font-label text-label-md text-on-surface-variant transition-colors hover:text-on-surface aria-pressed:bg-primary aria-pressed:text-on-primary aria-pressed:shadow-[0_6px_14px_-6px_rgb(var(--c-primary)/0.7)]"
          >
            {RANGE_LABELS[key]}
          </button>
        ))}
      </div>
      {range.key === 'custom' && (
        <form onSubmit={apply} className="flex flex-wrap items-center gap-xs font-body text-body-sm">
          <label htmlFor="range-from" className="sr-only">From</label>
          <input id="range-from" type="date" value={from} max={today} onChange={(event) => setFrom(event.target.value)} className="input w-auto py-1.5" />
          <span className="text-on-surface-variant">to</span>
          <label htmlFor="range-to" className="sr-only">To</label>
          <input id="range-to" type="date" value={to} max={today} onChange={(event) => setTo(event.target.value)} className="input w-auto py-1.5" />
          <button type="submit" className="pill-outline py-1.5">Apply</button>
        </form>
      )}
    </div>
  );
}

function greeting(date: Date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Admin layout: a dark violet sidebar (a drawer on phones), a light top bar and the page, separate from the social app. */
export function AdminShell({ section, title, range, onRangeChange, onRefresh, refreshing, updatedAt, badges, children }: AdminShellProps) {
  const { profile, user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const now = new Date();
  const firstName = (profile?.displayName ?? '').trim().split(/\s+/)[0] || 'Admin';
  const isOverview = section === 'overview' && !title;

  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setDrawer(false);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [drawer]);
  // "/" jumps to the search box, like most dashboards.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      if (target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName))) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function logOut() {
    await signOut();
    navigate('/admin/login', { replace: true });
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const term = search.trim();
    navigate(term ? `/admin/users?q=${encodeURIComponent(term)}` : '/admin/users');
  }

  const updated = updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

  return (
    <div className="admin-theme relative min-h-dvh overflow-x-hidden bg-surface-container-low text-on-surface">
      {/* Soft violet and pink glow behind the page */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(48rem_26rem_at_88%_-8%,rgba(214,41,118,0.10),transparent_65%),radial-gradient(56rem_30rem_at_35%_-14%,rgba(109,74,255,0.13),transparent_65%)] dark:bg-[radial-gradient(48rem_26rem_at_88%_-8%,rgba(214,41,118,0.12),transparent_65%),radial-gradient(56rem_30rem_at_35%_-14%,rgba(109,74,255,0.18),transparent_65%)]"
      />

      <div className="relative flex">
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 lg:block">
          <Sidebar section={section} badges={badges} onSignOut={() => void logOut()} />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 border-b border-outline-variant/70 bg-surface-container-low/80 backdrop-blur-xl" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
            <div className="flex h-16 items-center gap-sm px-md lg:px-xl">
              <button type="button" onClick={() => setDrawer(true)} aria-label="Open admin menu" aria-expanded={drawer} className="icon-btn h-10 w-10 shrink-0 text-on-surface lg:hidden">
                <Icon name="menu" className="text-[22px]" />
              </button>
              <Link to="/admin/dashboard" className="flex shrink-0 items-center gap-xs lg:hidden" aria-label="Realfeed admin">
                <BrandMark className="h-8 w-8 text-[15px]" />
                <span className="hidden font-headline text-title-md text-on-surface min-[400px]:inline">Admin</span>
              </Link>
              <form role="search" onSubmit={submitSearch} className="hidden w-full max-w-md md:block">
                <label htmlFor="admin-search" className="sr-only">Search users</label>
                <div className="relative">
                  <Icon name="search" className="input-icon" />
                  <input
                    ref={searchRef}
                    id="admin-search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search people by name, @username or email"
                    className="w-full rounded-full border border-outline-variant bg-surface py-2.5 pl-10 pr-12 font-body text-body-sm text-on-surface shadow-sm placeholder:text-on-surface-variant focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15"
                  />
                  <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-outline-variant bg-surface-secondary px-1.5 font-body text-[11px] text-on-surface-variant">/</kbd>
                </div>
              </form>
              <div className="ml-auto flex items-center gap-xs">
                <Link to="/admin/users" className="icon-btn h-10 w-10 shrink-0 text-on-surface md:hidden" aria-label="Search users">
                  <Icon name="search" className="text-[20px]" />
                </Link>
                <button type="button" onClick={onRefresh} className="pill-outline min-h-[40px] shrink-0 py-1.5 shadow-sm" aria-label="Refresh data" title={`Updated ${updated}`}>
                  <Icon name="refresh" className={`text-[16px] ${refreshing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
                <Link to="/profile" aria-label="Your profile" className="inline-flex h-10 w-10 shrink-0 overflow-hidden rounded-full ring-2 ring-surface shadow-sm">
                  <Avatar name={profile?.displayName ?? user?.email ?? 'Admin'} url={profile?.avatarUrl ?? null} className="h-full w-full" />
                </Link>
              </div>
            </div>
          </header>

          <main id="admin-main" className="min-w-0 flex-1 px-md pb-2xl pt-lg lg:px-xl">
            <div className="mx-auto flex max-w-6xl flex-col gap-lg">
              <div className="flex flex-col gap-sm">
                <div className="flex flex-wrap items-end justify-between gap-sm">
                  <div className="min-w-0">
                    <p className="admin-eyebrow">
                      {now.toLocaleDateString('en-IN', { weekday: 'long' })} · {now.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}
                    </p>
                    <h1 className="font-headline text-headline-lg-mobile tracking-tight text-on-surface md:text-headline-lg">
                      {isOverview ? `${greeting(now)}, ${firstName}` : title ?? ADMIN_TITLES[section]}
                    </h1>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-sm py-1 font-body text-body-sm text-on-surface-variant shadow-sm ring-1 ring-outline-variant">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E]" aria-hidden="true" />
                    Updated {updated}
                  </span>
                </div>
                {RANGED_SECTIONS.includes(section) && !title && <RangeControl range={range} onChange={onRangeChange} />}
              </div>
              {children}
            </div>
          </main>
        </div>
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
          <button type="button" aria-label="Close admin menu" onClick={() => setDrawer(false)} className="absolute inset-0 bg-[#0D0824]/50 backdrop-blur-sm" />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] shadow-2xl" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
            <Sidebar section={section} badges={badges} onNavigate={() => setDrawer(false)} onSignOut={() => void logOut()} onClose={() => setDrawer(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

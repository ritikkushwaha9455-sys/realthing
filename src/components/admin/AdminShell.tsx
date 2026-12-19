import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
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
    <nav aria-label="Admin sections" className="flex flex-col gap-md">
      {ADMIN_NAV.map((group) => (
        <div key={group.group ?? 'main'} className="flex flex-col gap-0.5">
          {group.group && <p className="px-sm pb-1 font-label text-label-sm uppercase tracking-wide text-on-surface-variant">{group.group}</p>}
          {group.items.map((item) => {
            const count = badges[item.id] ?? 0;
            return (
              <NavLink
                key={item.id}
                to={item.id === 'overview' ? '/admin/dashboard' : `/admin/${item.id}`}
                end
                onClick={onNavigate}
                aria-current={section === item.id ? 'page' : undefined}
                className={`flex items-center gap-sm rounded-md px-sm py-2 font-body text-body-md transition-colors ${
                  section === item.id ? 'bg-surface-secondary font-label text-on-surface' : 'text-on-surface-variant hover:bg-surface-secondary hover:text-on-surface'
                }`}
              >
                <Icon name={item.icon} className="text-[18px]" />
                <span className="flex-1 truncate">{item.label}</span>
                {count > 0 && (
                  <span className="rounded-full bg-error px-1.5 py-0.5 font-label text-[11px] leading-none text-white" aria-label={`${count} waiting`}>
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
      <div role="group" aria-label="Date range" className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface-secondary p-1">
        {(Object.keys(RANGE_LABELS) as RangeKey[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => pick(key)}
            aria-pressed={range.key === key}
            className="min-h-[32px] shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 font-label text-label-md text-on-surface-variant transition-colors hover:text-on-surface aria-pressed:bg-surface aria-pressed:text-on-surface aria-pressed:shadow-sm"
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

/** Admin layout: its own top bar and sidebar (a drawer on phones), separate from the social app's layout. */
export function AdminShell({ section, title, range, onRangeChange, onRefresh, refreshing, updatedAt, badges, children }: AdminShellProps) {
  const { profile, user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState('');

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

  async function logOut() {
    await signOut();
    navigate('/admin/login', { replace: true });
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const term = search.trim();
    navigate(term ? `/admin/users?q=${encodeURIComponent(term)}` : '/admin/users');
  }

  return (
    <div className="min-h-dvh overflow-x-hidden bg-surface-container-low">
      <header className="sticky top-0 z-40 border-b border-outline-variant bg-surface">
        <div className="flex h-14 items-center gap-sm px-md lg:px-lg">
          <button type="button" onClick={() => setDrawer(true)} aria-label="Open admin menu" aria-expanded={drawer} className="icon-btn h-10 w-10 shrink-0 text-on-surface lg:hidden">
            <Icon name="menu" className="text-[22px]" />
          </button>
          <Link to="/admin/dashboard" className="flex shrink-0 items-center gap-xs font-headline text-title-lg text-on-surface">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary font-headline text-[15px] text-on-primary">R</span>
            <span><span className="hidden min-[400px]:inline">Realfeed </span><span className="font-body text-body-md text-on-surface-variant">Admin</span></span>
          </Link>
          <form role="search" onSubmit={submitSearch} className="mx-auto hidden w-full max-w-sm md:block">
            <label htmlFor="admin-search" className="sr-only">Search users</label>
            <div className="relative">
              <Icon name="search" className="input-icon" />
              <input
                id="admin-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search users by name, @username or email"
                className="w-full rounded-full border border-outline-variant bg-surface-secondary py-1.5 pl-10 pr-md font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:bg-surface focus:outline-none"
              />
            </div>
          </form>
          <div className="ml-auto flex items-center gap-xs md:ml-0">
            <Link to="/admin/users" className="icon-btn h-10 w-10 shrink-0 text-on-surface md:hidden" aria-label="Search users">
              <Icon name="search" className="text-[20px]" />
            </Link>
            <button type="button" onClick={onRefresh} className="pill-outline min-h-[40px] shrink-0 py-1.5" aria-label="Refresh data" title={`Updated ${updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`}>
              <Icon name="refresh" className={`text-[16px] ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <Link to="/" className="icon-btn hidden text-on-surface sm:inline-flex" aria-label="Back to Realfeed" title="Back to Realfeed">
              <Icon name="home" className="text-[20px]" />
            </Link>
            <Link to="/profile" aria-label="Your profile" className="inline-flex h-10 w-10 shrink-0 overflow-hidden rounded-full border border-outline-variant">
              <Avatar name={profile?.displayName ?? user?.email ?? 'Admin'} url={profile?.avatarUrl ?? null} className="h-full w-full" />
            </Link>
            <button type="button" onClick={() => void logOut()} className="icon-btn hidden text-on-surface sm:inline-flex" aria-label="Sign out" title="Sign out">
              <Icon name="logout" className="text-[20px]" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex">
        <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-60 shrink-0 overflow-y-auto border-r border-outline-variant bg-surface p-md lg:block">
          <div className="flex min-h-full flex-col gap-md">
            <Nav section={section} badges={badges} />
            <button type="button" onClick={() => void logOut()} className="mt-auto flex items-center gap-sm rounded-md px-sm py-2 text-left font-body text-body-md text-on-surface-variant hover:bg-surface-secondary hover:text-on-surface">
              <Icon name="logout" className="text-[18px]" />
              Sign out
            </button>
          </div>
        </aside>

        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
            <button type="button" aria-label="Close admin menu" onClick={() => setDrawer(false)} className="absolute inset-0 bg-black/40" />
            <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col gap-md overflow-y-auto bg-surface p-md shadow-xl" style={{ paddingTop: 'max(1rem, env(safe-area-inset-top, 0px))' }}>
              <div className="flex items-center justify-between">
                <span className="font-headline text-title-lg text-on-surface">Admin</span>
                <button type="button" onClick={() => setDrawer(false)} aria-label="Close admin menu" className="icon-btn text-on-surface">
                  <Icon name="close" className="text-[22px]" />
                </button>
              </div>
              <Nav section={section} badges={badges} onNavigate={() => setDrawer(false)} />
              <Link to="/" className="mt-auto flex items-center gap-sm rounded-md px-sm py-2 font-body text-body-md text-on-surface-variant hover:bg-surface-secondary">
                <Icon name="home" className="text-[18px]" />
                Back to Realfeed
              </Link>
              <button type="button" onClick={() => void logOut()} className="flex items-center gap-sm rounded-md px-sm py-2 text-left font-body text-body-md text-on-surface-variant hover:bg-surface-secondary">
                <Icon name="logout" className="text-[18px]" />
                Sign out
              </button>
            </div>
          </div>
        )}

        <main id="admin-main" className="min-w-0 flex-1 px-md pb-2xl pt-lg lg:px-xl">
          <div className="mx-auto flex max-w-6xl flex-col gap-lg">
            <div className="flex flex-col gap-sm">
              <div className="flex flex-wrap items-end justify-between gap-sm">
                <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">{title ?? ADMIN_TITLES[section]}</h1>
                <span className="font-body text-body-sm text-on-surface-variant">
                  Updated {updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                </span>
              </div>
              {RANGED_SECTIONS.includes(section) && !title && <RangeControl range={range} onChange={onRangeChange} />}
            </div>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

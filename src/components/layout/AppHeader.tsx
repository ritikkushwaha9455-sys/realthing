import { useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMessages } from '../../context/MessagesContext';
import { useNotifications } from '../../context/NotificationsContext';
import { Avatar } from '../ui/Avatar';
import { BrandLink } from '../ui/BrandLink';
import { Icon } from '../ui/Icon';
import { InstallAppButton } from '../pwa/InstallAppButton';
import { useInstallApp } from '../../lib/pwa';

interface AppHeaderProps {
  menuOpen: boolean;
  onToggleMenu: () => void;
}

export function AppHeader({ menuOpen, onToggleMenu }: AppHeaderProps) {
  const { user, profile, isAdmin } = useAuth();
  const { unreadCount } = useNotifications();
  const { unread: unreadMessages } = useMessages();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { showInstallButton } = useInstallApp();
  const [params, setParams] = useSearchParams();
  const [localQuery, setLocalQuery] = useState('');

  const onProfile = pathname === '/profile' || pathname.startsWith('/u/');
  // On the feed and on profiles the search box filters the page live; elsewhere it searches the feed.
  const liveSearch = pathname === '/' || onProfile;
  const query = liveSearch ? params.get('q') ?? '' : localQuery;

  function changeQuery(value: string) {
    if (!liveSearch) {
      setLocalQuery(value);
      return;
    }
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (value) next.set('q', value);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!liveSearch && localQuery.trim()) {
      navigate(`/?q=${encodeURIComponent(localQuery.trim())}`);
      setLocalQuery('');
    }
  }

  return (
    // On phones: a translucent iOS-style bar with a hairline edge that clears the notch.
    <header
      className="sticky top-0 z-30 border-b-[0.5px] border-black/15 bg-surface/80 backdrop-blur-xl backdrop-saturate-150 dark:border-white/15 lg:border-b lg:border-outline-variant lg:bg-surface lg:backdrop-blur-none lg:backdrop-saturate-100"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="mx-auto flex h-[52px] max-w-7xl items-center justify-between gap-2 px-md min-[360px]:gap-md lg:h-16 lg:px-xl">
        <div className="flex items-center gap-lg">
          <div className="flex items-center gap-1 min-[360px]:gap-sm">
            <button
              type="button"
              onClick={onToggleMenu}
              aria-controls="sidebar-nav"
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="icon-btn h-10 w-10 shrink-0 text-on-surface lg:hidden"
            >
              <Icon name={menuOpen ? 'close' : 'menu'} className="text-[22px]" />
            </button>
            <BrandLink compactText={showInstallButton} />
          </div>
          <nav aria-label="Top navigation" className="hidden items-center gap-md xl:flex">
            <NavLink to="/explore" className="font-body text-body-md text-on-surface-variant transition-colors duration-state-change hover:text-on-surface aria-[current=page]:font-label aria-[current=page]:text-on-surface">
              Explore
            </NavLink>
            <Link to="/?tab=photo" className="font-body text-body-md text-on-surface-variant transition-colors duration-state-change hover:text-on-surface">
              Moments
            </Link>
            {!user && (
              <Link to="/login" className="font-body text-body-md text-on-surface-variant transition-colors duration-state-change hover:text-on-surface">
                Sign in
              </Link>
            )}
          </nav>
        </div>

        <form role="search" onSubmit={submit} className="mx-auto hidden max-w-md flex-1 sm:flex">
          <label htmlFor="site-search" className="sr-only">
            {onProfile ? 'Search profile posts' : 'Search the feed'}
          </label>
          <div className="relative flex w-full items-center">
            <Icon name="search" className="input-icon" />
            <input
              id="site-search"
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
              placeholder="Find your people, find your inspiration..."
              className="w-full rounded-full border border-outline-variant bg-surface-secondary py-2 pl-10 pr-md font-body text-body-sm text-on-surface transition-colors duration-state-change placeholder:text-on-surface-variant focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/10"
            />
          </div>
        </form>

        <div className="flex shrink-0 items-center gap-0.5 min-[340px]:gap-1 sm:gap-sm">
          {user ? (
            <>
              <InstallAppButton compact={isAdmin} />
              <Link to="/explore" className="chip-btn h-10 w-10 justify-center border-transparent bg-transparent p-0 lg:hidden" aria-label="Search">
                <Icon name="search" className="text-[22px]" />
              </Link>
              <Link to="/messages" className="chip-btn hidden lg:inline-flex" aria-label={`Messages${unreadMessages ? `, ${unreadMessages} unread` : ''}`}>
                <Icon name="messages" className="text-[18px]" />
                <span>Messages</span>
                {unreadMessages > 0 && <span className="badge-count">{unreadMessages > 99 ? '99+' : unreadMessages}</span>}
              </Link>
              {isAdmin && (
                <Link to="/admin/dashboard" className="chip-btn h-10 w-10 justify-center border-transparent bg-transparent p-0 lg:hidden" aria-label="Admin dashboard" title="Admin dashboard">
                  <Icon name="dashboard" className="text-[22px]" />
                </Link>
              )}
              <Link to="/notifications" className="chip-btn h-10 min-w-10 justify-center p-0 max-lg:border-transparent max-lg:bg-transparent md:h-auto md:px-3 md:py-1.5" aria-label={`Activity${unreadCount ? `, ${unreadCount} new` : ''}`}>
                <Icon name="notifications" className="text-[22px] lg:text-[18px]" />
                <span className="hidden md:inline">Activity</span>
                {unreadCount > 0 && <span className="badge-count absolute -right-1.5 -top-1.5 md:static">{unreadCount > 99 ? '99+' : unreadCount}</span>}
              </Link>
              <Link to="/settings" className="chip-btn hidden sm:inline-flex" aria-label="Settings">
                <Icon name="settings" className="text-[18px]" />
                <span className="hidden md:inline">Settings</span>
              </Link>
              <Link
                to="/profile"
                aria-label="My profile"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-outline-variant transition-opacity active:opacity-60 lg:h-10 lg:w-10 duration-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Avatar name={profile?.displayName ?? user.email ?? 'You'} url={profile?.avatarUrl ?? null} className="h-full w-full" />
              </Link>
            </>
          ) : (
            <>
              <InstallAppButton />
              <Link to="/login" className="btn-ghost">
                Log in
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

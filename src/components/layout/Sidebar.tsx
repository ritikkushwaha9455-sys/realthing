import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useComposer } from '../../context/ComposerContext';
import { useMessages } from '../../context/MessagesContext';
import { useNotifications } from '../../context/NotificationsContext';
import { FEED_FILTERS, parseFeedFilter } from '../../lib/feed-filters';
import { useInstallApp } from '../../lib/pwa';

// The sidebar lists feeds in the order of the Stitch design (tabs use a different order).
const SIDEBAR_ORDER = ['all', 'following', 'reel', 'photo', 'thought', 'song'];
const SIDEBAR_ITEMS = SIDEBAR_ORDER.map((value) => FEED_FILTERS.find((item) => item.value === value)!);
import { Icon } from '../ui/Icon';

export function Sidebar({ open }: { open: boolean }) {
  const { user, isAdmin, signOut } = useAuth();
  const { unreadCount } = useNotifications();
  const { unread: unreadMessages } = useMessages();
  const { openComposer } = useComposer();
  const { canInstall, install } = useInstallApp();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const activeFilter = pathname.startsWith('/reels') ? 'reel' : pathname === '/' ? parseFeedFilter(params.get('tab')) : null;

  async function logOut() {
    await signOut();
    navigate('/login');
  }

  return (
    <aside
      id="sidebar-nav"
      className={`card flex-col gap-lg p-md lg:sticky lg:top-24 lg:col-span-3 lg:flex ${open ? 'flex' : 'hidden'}`}
    >
      <nav aria-label="Primary navigation" className="flex flex-col gap-xs">
        <p className="px-3 pb-xs font-label text-label-sm uppercase text-on-surface-variant">Your daily rabbit hole</p>
        {SIDEBAR_ITEMS.map((item) => (
          <Link
            key={item.value}
            to={item.value === 'all' ? '/' : item.value === 'reel' ? '/reels' : `/?tab=${item.value}`}
            aria-current={activeFilter === item.value ? 'page' : undefined}
            className="nav-item"
          >
            <Icon name={item.icon} className="text-[19px]" />
            {item.sidebarLabel}
          </Link>
        ))}
      </nav>

      <hr className="border-outline-variant" />

      <nav aria-label="Account navigation" className="flex flex-col gap-xs">
        {user ? (
          <>
            <NavLink to="/profile" className="nav-item-quiet">
              <Icon name="person" className="text-[19px]" />
              My profile
            </NavLink>
            <NavLink to="/messages" className="nav-item-quiet justify-between">
              <span className="flex items-center gap-sm">
                <Icon name="messages" className="text-[19px]" />
                Messages
              </span>
              {unreadMessages > 0 && <span className="badge-count">{unreadMessages > 99 ? '99+' : unreadMessages}</span>}
            </NavLink>
            <NavLink to="/notifications" className="nav-item-quiet justify-between">
              <span className="flex items-center gap-sm">
                <Icon name="notifications" className="text-[19px]" />
                Notifications
              </span>
              {unreadCount > 0 && <span className="badge-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
            </NavLink>
            <NavLink to="/settings" className="nav-item-quiet">
              <Icon name="settings" className="text-[19px]" />
              Settings
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin/dashboard" className="nav-item-quiet">
                <Icon name="dashboard" className="text-[19px]" />
                Dashboard
              </NavLink>
            )}
            <button type="button" onClick={logOut} className="nav-item-quiet font-label text-label-lg text-accent">
              <Icon name="logout" className="text-[19px]" />
              Log out
            </button>
          </>
        ) : (
          <>
            <NavLink to="/login" className="nav-item-quiet">
              <Icon name="login" className="text-[19px]" />
              Log in
            </NavLink>
            <NavLink to="/signup" className="nav-item-quiet">
              <Icon name="person_add" className="text-[19px]" />
              Create an account
            </NavLink>
          </>
        )}
      </nav>

      {canInstall && (
        <button type="button" onClick={() => void install()} className="btn-secondary w-full">
          <Icon name="download" className="text-[18px]" />
          Install app
        </button>
      )}

      <button type="button" onClick={openComposer} className="btn-primary w-full">
        <Icon name="add" className="text-[18px]" />
        Create a post
      </button>

      <div className="flex flex-col gap-sm rounded-lg bg-brand-pink p-md text-on-brand-pink">
        <Icon name="asterisk" className="text-[24px] text-accent" />
        <h2 className="font-title text-title-lg leading-snug">Don’t blend in.</h2>
        <p className="font-body text-body-sm text-accent">Your weird. Your wonderful. Your corner of the internet.</p>
      </div>
    </aside>
  );
}

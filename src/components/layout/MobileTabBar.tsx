import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useComposer } from '../../context/ComposerContext';
import { useMessages } from '../../context/MessagesContext';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

// iOS-style tab bar: one icon family (Lucide), 24px, with a small label under each icon.
// Inactive tabs use the iOS system grey; the current tab is filled and dark; a tab dims while pressed.
const itemClass =
  'relative flex h-full w-full flex-col items-center justify-center gap-[3px] text-[#8E8E93] transition-[color,opacity] duration-state-change hover:text-[#111827] active:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary aria-[current=page]:text-[#111827] dark:text-[#8E8E93] dark:hover:text-white dark:aria-[current=page]:text-white';

function TabIcon({ name, active, className = '' }: { name: string; active: boolean; className?: string }) {
  return <Icon name={name} filled={active} strokeWidth={active ? 2 : 1.75} className={`text-[24px] ${className}`} />;
}

function TabLabel({ children }: { children: string }) {
  return (
    <span aria-hidden="true" className="text-[10px] font-medium leading-none tracking-[0.1px]">
      {children}
    </span>
  );
}

// Active Reels icon: a filled square with the play triangle cut out (in the bar's own colour).
const KNOCKOUT = '[&_path]:fill-white [&_path]:stroke-white dark:[&_path]:fill-[#0B0F14] dark:[&_path]:stroke-[#0B0F14]';

/** Bottom navigation on phones and tablets: Home, Messages, Create, Reels, Profile. (Search lives in the top header.) */
export function MobileTabBar() {
  const { user, profile } = useAuth();
  const { openComposer } = useComposer();
  const { unread } = useMessages();
  const { pathname } = useLocation();

  const isHome = pathname === '/';
  const isReels = pathname.startsWith('/reels');
  const isMessages = pathname.startsWith('/messages');
  const isProfile = pathname === '/profile' || (Boolean(profile) && pathname === `/u/${profile?.handle}`);
  const current = (active: boolean) => (active ? ('page' as const) : undefined);

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t-[0.5px] border-black/15 bg-white/80 backdrop-blur-xl backdrop-saturate-150 dark:border-white/15 dark:bg-[#0B0F14]/80 lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)' }}
    >
      <ul className="grid h-14 w-full grid-cols-5 px-xs">
        <li>
          <Link to="/" aria-label="Home" aria-current={current(isHome)} className={itemClass}>
            <TabIcon name="home" active={isHome} />
            <TabLabel>Home</TabLabel>
          </Link>
        </li>
        <li>
          <Link to={user ? '/messages' : '/login'} aria-label={unread ? `Messages, ${unread} unread` : 'Messages'} aria-current={current(isMessages)} className={itemClass}>
            <TabIcon name="messages" active={isMessages} />
            <TabLabel>Messages</TabLabel>
            {unread > 0 && (
              <span className="badge-count absolute left-1/2 top-1 ml-1.5 h-[18px] min-w-[18px] border-2 border-white px-1 text-[10px] dark:border-[#0B0F14]" aria-hidden="true">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </Link>
        </li>
        <li>
          <button type="button" onClick={openComposer} aria-label="Create a post" className={itemClass}>
            <TabIcon name="create" active={false} />
            <TabLabel>Create</TabLabel>
          </button>
        </li>
        <li>
          <Link to="/reels" aria-label="Reels" aria-current={current(isReels)} className={itemClass}>
            <TabIcon name="reels" active={isReels} className={isReels ? KNOCKOUT : ''} />
            <TabLabel>Reels</TabLabel>
          </Link>
        </li>
        <li>
          <Link to={user ? '/profile' : '/login'} aria-label={user ? 'My profile' : 'Log in'} aria-current={current(isProfile)} className={`${itemClass} group`}>
            {user && profile ? (
              <span className="flex h-6 w-6 items-center justify-center rounded-full p-[1.5px] ring-[1.5px] ring-transparent transition-shadow group-aria-[current=page]:ring-[#111827] dark:group-aria-[current=page]:ring-white">
                <Avatar name={profile.displayName} url={profile.avatarUrl} className="h-[21px] w-[21px]" textClassName="text-[9px]" />
              </span>
            ) : (
              <TabIcon name="account_circle" active={false} />
            )}
            <TabLabel>{user ? 'Profile' : 'Log in'}</TabLabel>
          </Link>
        </li>
      </ul>
    </nav>
  );
}

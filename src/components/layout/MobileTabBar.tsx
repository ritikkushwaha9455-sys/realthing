import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useComposer } from '../../context/ComposerContext';
import { useMessages } from '../../context/MessagesContext';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

// One icon family (Lucide), 24px, same line weight; the current tab is filled / bolder and darker.
const itemClass =
  'relative flex h-full w-full items-center justify-center text-[#6B7280] transition-colors duration-state-change hover:text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary aria-[current=page]:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-white dark:aria-[current=page]:text-white';

function TabIcon({ name, active, className = '' }: { name: string; active: boolean; className?: string }) {
  return <Icon name={name} filled={active} strokeWidth={active ? 2 : 1.75} className={`text-[24px] ${className}`} />;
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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-md dark:border-white/10 dark:bg-[#0B0F14]/95 lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)', paddingLeft: 'env(safe-area-inset-left, 0px)', paddingRight: 'env(safe-area-inset-right, 0px)' }}
    >
      <ul className="grid h-14 w-full grid-cols-5 px-xs">
        <li>
          <Link to="/" aria-label="Home" aria-current={current(isHome)} className={itemClass}>
            <TabIcon name="home" active={isHome} />
          </Link>
        </li>
        <li>
          <Link to={user ? '/messages' : '/login'} aria-label={unread ? `Messages, ${unread} unread` : 'Messages'} aria-current={current(isMessages)} className={itemClass}>
            <TabIcon name="messages" active={isMessages} />
            {unread > 0 && (
              <span className="badge-count absolute left-1/2 top-2 ml-1.5 h-[18px] min-w-[18px] border-2 border-white px-1 text-[10px] dark:border-[#0B0F14]" aria-hidden="true">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </Link>
        </li>
        <li>
          <button type="button" onClick={openComposer} aria-label="Create a post" className={itemClass}>
            <TabIcon name="create" active={false} />
          </button>
        </li>
        <li>
          <Link to="/reels" aria-label="Reels" aria-current={current(isReels)} className={itemClass}>
            <TabIcon name="reels" active={isReels} className={isReels ? KNOCKOUT : ''} />
          </Link>
        </li>
        <li>
          <Link to={user ? '/profile' : '/login'} aria-label={user ? 'My profile' : 'Log in'} aria-current={current(isProfile)} className={`${itemClass} group`}>
            {user && profile ? (
              <span className="rounded-full p-[2px] ring-[1.5px] ring-transparent transition-shadow group-aria-[current=page]:ring-[#111827] dark:group-aria-[current=page]:ring-white">
                <Avatar name={profile.displayName} url={profile.avatarUrl} className="h-[26px] w-[26px]" textClassName="text-[10px]" />
              </span>
            ) : (
              <TabIcon name="account_circle" active={false} />
            )}
          </Link>
        </li>
      </ul>
    </nav>
  );
}

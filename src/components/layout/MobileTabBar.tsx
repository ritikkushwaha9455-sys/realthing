import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useComposer } from '../../context/ComposerContext';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

const itemClass =
  'flex h-full w-full items-center justify-center rounded-md text-on-surface-variant transition-colors duration-state-change hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-[current=page]:text-on-surface';

/** Instagram-style bottom navigation on phones and tablets: Home, Explore, Create, Videos, Profile. */
export function MobileTabBar() {
  const { user, profile } = useAuth();
  const { openComposer } = useComposer();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const tab = params.get('tab');

  const isHome = pathname === '/' && tab !== 'reel';
  const isVideos = pathname === '/' && tab === 'reel';
  const isExplore = pathname.startsWith('/explore');
  const isProfile = pathname === '/profile' || (Boolean(profile) && pathname === `/u/${profile?.handle}`);
  const current = (active: boolean) => (active ? ('page' as const) : undefined);

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-outline-variant bg-surface/95 backdrop-blur lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <ul className="mx-auto grid h-14 max-w-md grid-cols-5 px-sm">
        <li>
          <Link to="/" aria-label="Home" aria-current={current(isHome)} className={itemClass}>
            <Icon name="home" className="text-[26px]" />
          </Link>
        </li>
        <li>
          <Link to="/explore" aria-label="Explore" aria-current={current(isExplore)} className={itemClass}>
            <Icon name="explore" className="text-[26px]" />
          </Link>
        </li>
        <li>
          <button type="button" onClick={openComposer} aria-label="Create a post" className={itemClass}>
            <Icon name="create" className="text-[28px]" />
          </button>
        </li>
        <li>
          <Link to="/?tab=reel" aria-label="Videos" aria-current={current(isVideos)} className={itemClass}>
            <Icon name="movie" className="text-[26px]" />
          </Link>
        </li>
        <li>
          <Link to={user ? '/profile' : '/login'} aria-label={user ? 'My profile' : 'Log in'} aria-current={current(isProfile)} className={`${itemClass} group`}>
            {user && profile ? (
              <span className="rounded-full p-0.5 ring-2 ring-transparent group-aria-[current=page]:ring-on-surface">
                <Avatar name={profile.displayName} url={profile.avatarUrl} className="h-7 w-7" textClassName="text-label-sm" />
              </span>
            ) : (
              <Icon name="person" className="text-[26px]" />
            )}
          </Link>
        </li>
      </ul>
    </nav>
  );
}

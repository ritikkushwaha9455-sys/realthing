import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { BrandLink } from '../ui/BrandLink';

const linkClass = 'w-fit font-body text-body-sm text-on-surface-variant transition-colors duration-state-change hover:text-on-surface';

export function SiteFooter() {
  const { user } = useAuth();
  return (
    <footer className="mt-lg border-t border-outline-variant bg-surface lg:mt-xl">
      <div className="flex flex-wrap items-center justify-center gap-x-md gap-y-xs px-md py-md font-body text-body-sm text-on-surface-variant lg:hidden">
        <Link to="/guidelines" className="inline-flex min-h-[40px] items-center hover:text-on-surface">Community guidelines</Link>
        <span>© {new Date().getFullYear()} Realfeed</span>
      </div>
      <div className="mx-auto hidden w-full max-w-7xl grid-cols-1 items-start gap-lg px-md py-xl md:grid-cols-12 lg:grid lg:px-xl">
        <div className="flex flex-col gap-sm md:col-span-5">
          <BrandLink small />
        </div>

        <nav aria-label="Explore" className="flex flex-col gap-xs md:col-span-3">
          <p className="mb-xs font-label text-label-sm uppercase text-on-surface-variant">Explore</p>
          <Link to="/" className={`${linkClass} text-on-surface`}>For you</Link>
          <Link to="/?tab=photo" className={linkClass}>Photos</Link>
          <Link to="/?tab=thought" className={linkClass}>Thoughts</Link>
          <Link to="/?tab=reel" className={linkClass}>Reels</Link>
          <Link to="/?tab=song" className={linkClass}>Songs</Link>
        </nav>

        <nav aria-label="Account" className="flex flex-col gap-xs md:col-span-4">
          <p className="mb-xs font-label text-label-sm uppercase text-on-surface-variant">Account</p>
          {user ? (
            <>
              <Link to="/profile" className={`${linkClass} text-on-surface`}>My profile</Link>
              <Link to="/settings" className={linkClass}>Settings</Link>
            </>
          ) : (
            <>
              <Link to="/login" className={`${linkClass} text-on-surface`}>Log in</Link>
              <Link to="/signup" className={linkClass}>Create an account</Link>
            </>
          )}
          <Link to="/guidelines" className={linkClass}>Community guidelines</Link>
          <p className="mt-sm font-body text-body-sm text-on-surface-variant">© {new Date().getFullYear()} Realfeed. All rights reserved.</p>
        </nav>
      </div>
    </footer>
  );
}

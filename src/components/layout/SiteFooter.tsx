import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { SITE, SITE_LINKS } from '../../content/site';
import { BrandLink } from '../ui/BrandLink';

const linkClass = 'w-fit font-body text-body-sm text-on-surface-variant transition-colors duration-state-change hover:text-on-surface';
const headingClass = 'mb-xs font-label text-label-sm uppercase text-on-surface-variant';

export function SiteFooter() {
  const { user } = useAuth();
  const year = new Date().getFullYear();
  return (
    <footer className="mt-lg border-t border-outline-variant bg-surface lg:mt-xl">
      {/* Phones and tablets: one compact block of links. */}
      <div className="flex flex-col items-center gap-sm px-md py-md lg:hidden">
        <nav aria-label="About and legal" className="flex flex-wrap justify-center gap-x-md gap-y-0 font-body text-body-sm text-on-surface-variant">
          {SITE_LINKS.map((item) => (
            <Link key={item.to} to={item.to} className="inline-flex min-h-[36px] items-center hover:text-on-surface">
              {item.label}
            </Link>
          ))}
        </nav>
        <p className="font-body text-body-sm text-on-surface-variant">© {year} {SITE.name}. All rights reserved.</p>
      </div>

      {/* Computers: columns. */}
      <div className="mx-auto hidden w-full max-w-7xl grid-cols-12 items-start gap-lg px-xl py-xl lg:grid">
        <div className="col-span-4 flex flex-col gap-sm">
          <BrandLink small />
          <p className="max-w-xs font-body text-body-sm text-on-surface-variant">
            Less perfect. More personal. A social app for real photos, reels, stories, songs and thoughts.
          </p>
          <p className="mt-sm font-body text-body-sm text-on-surface-variant">© {year} {SITE.name}. All rights reserved.</p>
        </div>

        <nav aria-label="Explore" className="col-span-2 flex flex-col gap-xs">
          <p className={headingClass}>Explore</p>
          <Link to="/" className={linkClass}>For you</Link>
          <Link to="/explore" className={linkClass}>Explore</Link>
          <Link to="/reels" className={linkClass}>Reels</Link>
          <Link to="/?tab=photo" className={linkClass}>Photos</Link>
          <Link to="/?tab=song" className={linkClass}>Songs</Link>
        </nav>

        <nav aria-label="Account" className="col-span-2 flex flex-col gap-xs">
          <p className={headingClass}>Account</p>
          {user ? (
            <>
              <Link to="/profile" className={linkClass}>My profile</Link>
              <Link to="/settings" className={linkClass}>Settings</Link>
              <Link to="/scheduled" className={linkClass}>Scheduled</Link>
            </>
          ) : (
            <>
              <Link to="/login" className={linkClass}>Log in</Link>
              <Link to="/signup" className={linkClass}>Create an account</Link>
            </>
          )}
        </nav>

        <nav aria-label="Company" className="col-span-2 flex flex-col gap-xs">
          <p className={headingClass}>Company</p>
          <Link to="/about" className={linkClass}>About</Link>
          <Link to="/contact" className={linkClass}>Contact</Link>
          <Link to="/guidelines" className={linkClass}>Community guidelines</Link>
        </nav>

        <nav aria-label="Legal" className="col-span-2 flex flex-col gap-xs">
          <p className={headingClass}>Legal</p>
          <Link to="/privacy" className={linkClass}>Privacy Policy</Link>
          <Link to="/terms" className={linkClass}>Terms of Service</Link>
          <Link to="/copyright" className={linkClass}>Copyright</Link>
        </nav>
      </div>
    </footer>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { GoogleButton } from '../auth/GoogleButton';
import { FormAlert } from '../auth/FormAlert';
import { Icon } from '../ui/Icon';
import { LogoMark } from '../ui/LogoMark';

/** Pages where visitors can read without being asked to log in. */
const FREE_PAGES = ['/guidelines', '/about', '/contact', '/privacy', '/terms', '/copyright'];
/** How long a visitor can scroll before the box appears. */
const SCROLL_MS = 3500;
/** …or how far (in screen heights) — roughly one or two posts. */
const SCROLL_SCREENS = 1.2;
/** Visitors who don't scroll still see it after this long. */
const IDLE_MS = 15000;

/**
 * Instagram-style: visitors can look at the feed for a moment, then a big Log in / Sign up box appears.
 * "Not now" hides it, but it comes back after a little more scrolling.
 */
export function GuestLoginPrompt() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const firstScrollAt = useRef<number | null>(null);
  const startY = useRef<number | null>(null);

  const isGuest = !loading && !user;
  const freePage = FREE_PAGES.some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`));
  const watching = isGuest && !freePage && !open;

  useEffect(() => {
    if (!watching) return;
    firstScrollAt.current = null;
    startY.current = null;
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      setOpen(true);
    };

    const positionOf = (target: EventTarget | null) =>
      target instanceof HTMLElement && target.scrollHeight > target.clientHeight ? target.scrollTop : window.scrollY;

    const onScroll = (event: Event) => {
      const now = Date.now();
      const y = positionOf(event.target);
      if (firstScrollAt.current === null) firstScrollAt.current = now;
      if (startY.current === null) startY.current = y;
      if (now - firstScrollAt.current >= SCROLL_MS || Math.abs(y - startY.current) >= window.innerHeight * SCROLL_SCREENS) show();
    };
    const onGesture = () => {
      if (firstScrollAt.current === null) firstScrollAt.current = Date.now();
      else if (Date.now() - firstScrollAt.current >= SCROLL_MS) show();
    };

    // A repeat (after "Not now") waits a bit longer before it can idle-trigger.
    const idle = window.setTimeout(show, IDLE_MS * (round + 1));
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('wheel', onGesture, { passive: true });
    window.addEventListener('touchmove', onGesture, { passive: true });
    return () => {
      done = true;
      window.clearTimeout(idle);
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('wheel', onGesture);
      window.removeEventListener('touchmove', onGesture);
    };
  }, [watching, round]);

  // Logged in (or moved to a free page): close it.
  useEffect(() => {
    if (!isGuest || freePage) setOpen(false);
  }, [isGuest, freePage]);

  // Stop the page behind from scrolling while the box is up.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!open || !isGuest || freePage) return null;

  const next = `${location.pathname}${location.search}`;
  const nextQuery = next !== '/' ? `?next=${encodeURIComponent(next)}` : '';

  function notNow() {
    setOpen(false);
    setRound((value) => value + 1);
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 backdrop-blur-[3px] sm:items-center sm:p-md animate-[prompt-in_200ms_ease-out]">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="guest-login-title"
        className="w-full max-w-md rounded-t-3xl border border-outline-variant bg-surface p-lg shadow-2xl sm:rounded-3xl sm:p-xl"
        style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="flex flex-col items-center gap-sm text-center">
          <LogoMark className="h-10 w-11 text-on-surface" />
          <h2 id="guest-login-title" className="font-headline text-headline-md text-on-surface">
            See more on realfeed.
          </h2>
          <p className="max-w-xs font-body text-body-md text-on-surface-variant">
            Log in or create a free account to keep scrolling, follow people and share your own moments.
          </p>
        </div>

        <div className="mt-lg flex flex-col gap-sm">
          <FormAlert message={error} />
          <Link to={`/login${nextQuery}`} className="btn-primary w-full">
            <Icon name="login" className="text-[18px]" />
            Log in
          </Link>
          <Link to={`/signup${nextQuery}`} className="btn-secondary w-full">
            <Icon name="person_add" className="text-[18px]" />
            Create new account
          </Link>
          <GoogleButton next={next} onError={setError} />
          <button type="button" onClick={notNow} className="mt-xs self-center rounded-full px-md py-2 font-body text-body-sm text-on-surface-variant hover:bg-surface-secondary">
            Not now
          </button>
        </div>
      </section>
    </div>
  );
}

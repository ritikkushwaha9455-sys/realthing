import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSitePhotos } from '../../hooks/useSitePhotos';
import { SITE_LINKS } from '../../content/site';
import { BrandLink } from '../ui/BrandLink';
import { Icon } from '../ui/Icon';

interface AuthLayoutProps {
  /** The small hint + pill link in the top-right of the header. */
  headerHint?: string;
  headerLink?: { to: string; label: string };
  children: ReactNode;
}

/** Shared shell of the Log in, Create account, Check your inbox and reset screens. */
export function AuthLayout({ headerHint, headerLink, children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-outline-variant bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-md lg:px-xl">
          <BrandLink />
          {headerLink && (
            <div className="flex items-center gap-sm">
              {headerHint && (
                <span className="hidden font-body text-body-sm text-on-surface-variant sm:inline">{headerHint}</span>
              )}
              <Link to={headerLink.to} className="btn-ghost">
                {headerLink.label}
                <Icon name="arrow_forward" className="text-[16px]" />
              </Link>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-md px-md py-md sm:py-xl lg:grid-cols-12 lg:gap-xl lg:px-xl">
        <BrandPanel />
        <section className="card order-2 mx-auto flex w-full max-w-md flex-col gap-lg p-lg md:p-xl lg:order-2 lg:col-span-6">
          {children}
        </section>
      </main>

      <footer className="border-t border-outline-variant bg-surface">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-sm px-md py-md font-body text-body-sm text-on-surface-variant lg:px-xl">
          <p>© {new Date().getFullYear()} Realfeed. All rights reserved.</p>
          <nav aria-label="About and legal" className="flex flex-wrap gap-x-md gap-y-xs">
            {SITE_LINKS.map((item) => (
              <Link key={item.to} to={item.to} className="inline-flex min-h-[32px] items-center hover:text-on-surface">
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}

const FALLBACK_TILES = [
  { icon: 'photo_library', label: 'camera-roll moments', tone: 'from-[#ffb3c7] to-[#ff6f91]' },
  { icon: 'movie', label: 'reels, unfiltered', tone: 'from-[#c3b5ff] to-[#7b61ff]' },
  { icon: 'music_note', label: 'songs on repeat', tone: 'from-[#b8f2c9] to-[#3fbf7f]' },
  { icon: 'favorite', label: 'your people', tone: 'from-[#ffe0a3] to-[#ff9f43]' },
];
const TILT = ['lg:-rotate-3', 'lg:rotate-2', 'lg:rotate-3', 'lg:-rotate-2'];

/** Photo collage from real Realfeed posts (colour tiles until they load): a small strip above the form on phones, a big panel beside it on computers. */
function BrandPanel() {
  const photos = useSitePhotos(4);
  return (
    <section
      aria-label="Moments on Realfeed"
      className="order-1 mx-auto flex w-full max-w-md flex-col gap-lg rounded-3xl bg-brand-pink p-sm text-on-brand-pink shadow-sm lg:col-span-6 lg:max-w-none lg:p-xl"
    >
      <div className="hidden flex-col gap-xs lg:flex">
        <p className="text-balance font-display text-display-lg-mobile">
          Real moments. <span className="text-accent">Real people.</span>
        </p>
        <p className="font-body text-body-md text-on-brand-pink-muted">See what everyone is sharing today.</p>
      </div>

      <div className="grid grid-cols-4 gap-xs lg:grid-cols-2 lg:gap-md">
        {FALLBACK_TILES.map((tile, index) => {
          const photo = photos[index];
          return (
            <figure key={tile.label} className={`${TILT[index]} overflow-hidden rounded-xl border-2 border-surface bg-surface shadow-md transition-transform hover:rotate-0 lg:rounded-2xl lg:border-4`}>
              {photo ? (
                <img src={photo.url} alt={`Photo by @${photo.handle}`} loading="lazy" decoding="async" className="aspect-square w-full object-cover lg:aspect-[4/5]" />
              ) : (
                <div className={`flex aspect-square w-full flex-col lg:aspect-[4/5] items-center justify-center gap-sm bg-gradient-to-br ${tile.tone} text-white`}>
                  <Icon name={tile.icon} className="text-[22px] lg:text-[40px]" />
                  <span className="hidden px-sm text-center font-label text-label-md lg:block">{tile.label}</span>
                </div>
              )}
              {photo && <figcaption className="hidden truncate lg:block bg-surface px-sm py-1.5 font-body text-label-sm text-on-surface">@{photo.handle}</figcaption>}
            </figure>
          );
        })}
      </div>
    </section>
  );
}

/** Small pink icon tile + heading + subtitle at the top of each auth card. */
export function AuthHeading({ icon, title, subtitle, children }: { icon: string; title: string; subtitle: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-sm">
      <div className="flex h-10 w-10 items-center justify-center rounded-md bg-brand-pink text-accent">
        <Icon name={icon} className="text-[20px]" />
      </div>
      <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">{title}</h1>
      <p className="font-body text-body-md text-on-surface-variant">{subtitle}</p>
      {children}
    </div>
  );
}

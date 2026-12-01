import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BRAND_IMAGES } from '../../content/brand';
import { BrandLink } from '../ui/BrandLink';
import { Icon } from '../ui/Icon';
import { SafeImage } from '../ui/SafeImage';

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

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-xl px-md py-xl lg:grid-cols-12 lg:px-xl">
        <BrandPanel />
        <section className="card order-1 mx-auto flex w-full max-w-md flex-col gap-lg p-lg md:p-xl lg:order-2 lg:col-span-6">
          {children}
          <div className="flex items-center justify-center gap-xs border-t border-outline-variant pt-md text-on-surface-variant">
            <Icon name="verified_user" className="text-[16px]" />
            <span className="font-body text-body-sm">A little less scrolling. A little more living.</span>
          </div>
        </section>
      </main>

      <footer className="border-t border-outline-variant bg-surface">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-sm px-md py-md font-body text-body-sm text-on-surface-variant lg:px-xl">
          <p>© {new Date().getFullYear()} Realfeed. Keep it real.</p>
          <p>Thoughtfully connected.</p>
        </div>
      </footer>
    </div>
  );
}

/** Pink editorial card with the tilted polaroids. Shown below the form on phones. */
function BrandPanel() {
  return (
    <section
      aria-label="Realfeed brand story"
      className="order-2 flex flex-col justify-between gap-xl rounded-xl bg-brand-pink p-lg text-on-brand-pink shadow-sm md:p-xl lg:order-1 lg:col-span-6"
    >
      <div className="flex flex-col gap-md">
        <p className="font-label text-label-md uppercase text-accent">Less perfect. More personal.</p>
        <p className="text-balance font-display text-display-lg-mobile md:text-display-lg">
          Life’s not a highlight <span className="text-accent">reel.</span> <span aria-hidden="true">*</span>
        </p>
        <p className="max-w-sm text-pretty font-body text-body-md text-on-brand-pink-muted">
          The messy, the spontaneous, the actually-you. There’s a place for all of it.
        </p>
      </div>

      <div className="relative grid grid-cols-2 items-center gap-md pb-md pt-sm">
        <figure className="-rotate-3 rounded-md border border-outline-variant bg-surface p-2.5 pb-md shadow-md">
          <SafeImage
            src={BRAND_IMAGES.cafeTable.src}
            fallbackSrc={BRAND_IMAGES.cafeTable.fallback}
            alt="Outdoor café table in sunlight"
            loading="lazy"
            decoding="async"
            className="h-36 w-full rounded-sm object-cover"
          />
          <figcaption className="mt-2 font-body text-label-sm text-on-surface">offline looks good on you.</figcaption>
        </figure>
        <figure className="rotate-2 rounded-md border border-outline-variant bg-surface p-2.5 pb-md shadow-md">
          <SafeImage
            src={BRAND_IMAGES.studioPortrait.src}
            fallbackSrc={BRAND_IMAGES.studioPortrait.fallback}
            alt="Candid studio portrait"
            loading="lazy"
            decoding="async"
            className="h-36 w-full rounded-sm object-cover"
          />
          <figcaption className="mt-2 font-body text-label-sm text-on-surface">main character? just me.</figcaption>
        </figure>
        <span className="absolute -bottom-1 right-2 -rotate-3 rounded-full border border-primary bg-brand-lime px-4 py-1.5 font-label text-label-md text-on-brand-lime shadow-sm">
          100% you. 0% filter.
        </span>
      </div>

      <p className="font-body text-body-sm text-accent">Your people are here. Come as you are. ↗</p>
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

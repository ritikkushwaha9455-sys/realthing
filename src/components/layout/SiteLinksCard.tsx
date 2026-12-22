import { Link } from 'react-router-dom';
import { SITE_LINKS } from '../../content/site';
import { Icon } from '../ui/Icon';

/** iOS-style icon tile and one-line description for each About / legal page. */
export const SITE_LINK_STYLE: Record<string, { icon: string; tile: string; hint: string }> = {
  '/about': { icon: 'info', tile: 'bg-[#007AFF]', hint: 'What Realfeed is and who runs it' },
  '/contact': { icon: 'mail', tile: 'bg-[#34C759]', hint: 'Help, feedback and requests' },
  '/privacy': { icon: 'lock', tile: 'bg-[#5856D6]', hint: 'What we collect and your choices' },
  '/terms': { icon: 'scale', tile: 'bg-[#FF9500]', hint: 'The rules for using Realfeed' },
  '/copyright': { icon: 'copyright', tile: 'bg-[#FF2D55]', hint: 'Ownership and reporting copied work' },
  '/guidelines': { icon: 'heart_handshake', tile: 'bg-[#AF52DE]', hint: 'How we keep Realfeed kind and safe' },
};

/** Grouped list of the About, Contact and legal pages (used in Settings and at the end of those pages). */
export function SiteLinksCard({ title = 'About & legal', exclude }: { title?: string; exclude?: string }) {
  const links = SITE_LINKS.filter((item) => item.to !== exclude);
  return (
    <section aria-labelledby="site-links-heading" className="card-section">
      <h2 id="site-links-heading" className="font-title text-title-lg text-on-surface">
        {title}
      </h2>
      <ul className="-my-xs divide-y divide-outline-variant">
        {links.map((item) => {
          const style = SITE_LINK_STYLE[item.to];
          return (
            <li key={item.to}>
              <Link to={item.to} className="group flex min-h-[56px] items-center gap-sm rounded-sm py-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <span className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[7px] text-white ${style.tile}`}>
                  <Icon name={style.icon} className="text-[16px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-label text-label-lg text-on-surface">{item.label}</span>
                  <span className="block truncate font-body text-body-sm text-on-surface-variant">{style.hint}</span>
                </span>
                <Icon name="chevron_right" className="text-[20px] text-on-surface-variant transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

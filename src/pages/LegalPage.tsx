import { Link } from 'react-router-dom';
import { LEGAL_DOCS, type LegalBlock } from '../content/legal';
import { SITE, mailto } from '../content/site';
import { SiteLinksCard } from '../components/layout/SiteLinksCard';
import { Icon } from '../components/ui/Icon';
import { RichText } from '../components/ui/RichText';
import { usePageMeta } from '../hooks/usePageMeta';

function Block({ block }: { block: LegalBlock }) {
  if (Array.isArray(block)) {
    return (
      <ul className="flex max-w-prose list-disc flex-col gap-xs pl-lg marker:text-on-surface-variant">
        {block.map((item) => (
          <li key={item} className="text-pretty pl-1 font-body text-body-lg text-on-surface-variant">
            <RichText text={item} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface-variant">
      <RichText text={block} />
    </p>
  );
}

/** Privacy Policy, Terms of Service and Copyright policy: one layout, text from src/content/legal.ts. */
export function LegalPage({ doc: key }: { doc: keyof typeof LEGAL_DOCS }) {
  const doc = LEGAL_DOCS[key];
  usePageMeta(doc.metaTitle, doc.description);

  return (
    <>
      <section className="flex flex-col gap-sm">
        <p className="font-label text-label-md uppercase text-accent">{doc.eyebrow}</p>
        <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">{doc.title}</h1>
        <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface-variant">
          <RichText text={doc.intro} />
        </p>
        <div className="flex flex-wrap gap-xs pt-xs">
          <span className="inline-flex items-center gap-xs rounded-full bg-surface-secondary px-3 py-1.5 font-label text-label-md text-on-surface">
            <Icon name="calendar_today" className="text-[14px] text-on-surface-variant" />
            Last updated {doc.updated}
          </span>
          <span className="inline-flex items-center gap-xs rounded-full bg-surface-secondary px-3 py-1.5 font-label text-label-md text-on-surface">
            <Icon name="public" className="text-[14px] text-on-surface-variant" />
            {SITE.domain} and the Android app
          </span>
        </div>
      </section>

      <nav aria-labelledby="toc-heading" className="card-section">
        <h2 id="toc-heading" className="font-label text-label-md uppercase text-on-surface-variant">
          On this page
        </h2>
        <ol className="grid grid-cols-1 gap-x-lg gap-y-1 sm:grid-cols-2">
          {doc.sections.map((section, index) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="flex min-h-[36px] items-center gap-sm rounded-sm font-body text-body-md text-on-surface hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="w-5 shrink-0 text-right font-label text-label-md tabular-nums text-on-surface-variant">{index + 1}</span>
                {section.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <article aria-label={doc.title} className="card-section gap-xl">
        {doc.sections.map((section, index) => (
          <section
            key={section.id}
            id={section.id}
            aria-labelledby={`${section.id}-heading`}
            className="flex scroll-mt-24 flex-col gap-sm border-b border-outline-variant pb-xl last:border-b-0 last:pb-0"
          >
            <h2 id={`${section.id}-heading`} className="flex items-baseline gap-sm font-title text-title-lg text-on-surface">
              <span className="font-label text-label-lg tabular-nums text-on-surface-variant">{index + 1}.</span>
              {section.title}
            </h2>
            {section.blocks.map((block, i) => (
              <Block key={i} block={block} />
            ))}
          </section>
        ))}
      </article>

      <section className="card flex flex-col items-start gap-md p-lg sm:flex-row sm:items-center md:p-xl">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-on-surface">
          <Icon name="life_buoy" className="text-[22px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-title text-title-md text-on-surface">Questions about this page?</h2>
          <p className="font-body text-body-md text-on-surface-variant">We reply within {SITE.replyDays} working days.</p>
        </div>
        <div className="flex flex-wrap gap-sm">
          <a href={mailto(key === 'copyright' ? SITE.email.copyright : SITE.email.privacy, `Question about the ${doc.title}`)} className="btn-primary">
            <Icon name="mail" className="text-[18px]" />
            Email us
          </a>
          <Link to="/contact" className="btn-secondary">
            Contact page
          </Link>
        </div>
      </section>

      <SiteLinksCard title="More from Realfeed" exclude={doc.path} />
    </>
  );
}

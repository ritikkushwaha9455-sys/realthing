import { GUIDELINES, GUIDELINES_INTRO, GUIDELINES_UPDATED } from '../content/guidelines';
import { usePageMeta } from '../hooks/usePageMeta';

export function GuidelinesPage() {
  usePageMeta('Community guidelines · realfeed.', 'How we keep realfeed. real, kind and safe.');
  return (
    <>
      <section className="flex flex-col gap-xs">
        <p className="font-label text-label-md uppercase text-accent">Keep it real</p>
        <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">Community guidelines</h1>
        <p className="max-w-prose text-pretty font-body text-body-md text-on-surface-variant">{GUIDELINES_INTRO}</p>
      </section>
      <section aria-label="Guidelines" className="card-section gap-lg">
        {GUIDELINES.map((section) => (
          <div key={section.title} className="flex flex-col gap-sm border-b border-outline-variant pb-lg last:border-b-0 last:pb-0">
            <h2 className="font-title text-title-lg text-on-surface">{section.title}</h2>
            <ul className="flex max-w-prose list-disc flex-col gap-xs pl-lg marker:text-accent">
              {section.points.map((point) => (
                <li key={point} className="text-pretty font-body text-body-md text-on-surface-variant">
                  {point}
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="font-body text-body-sm text-on-surface-variant">Last updated {GUIDELINES_UPDATED}.</p>
      </section>
    </>
  );
}

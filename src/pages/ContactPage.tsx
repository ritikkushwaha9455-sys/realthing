import { Link } from 'react-router-dom';
import { SITE, mailto } from '../content/site';
import { SiteLinksCard } from '../components/layout/SiteLinksCard';
import { Icon } from '../components/ui/Icon';
import { usePageMeta } from '../hooks/usePageMeta';

type Topic = {
  icon: string;
  tile: string;
  title: string;
  text: string;
  email: string;
  subject: string;
  extra?: { to: string; label: string };
};

const TOPICS: Topic[] = [
  {
    icon: 'chat_bubble_outline',
    tile: 'bg-[#007AFF]',
    title: 'Questions and feedback',
    text: 'Ideas, questions about Realfeed, or something you would like us to add.',
    email: SITE.email.general,
    subject: 'Question about Realfeed',
  },
  {
    icon: 'key',
    tile: 'bg-[#34C759]',
    title: 'Help with your account',
    text: 'Cannot log in, no sign-in code, or think someone else used your account. Write from the email on your account.',
    email: SITE.email.support,
    subject: 'Help with my Realfeed account',
  },
  {
    icon: 'flag',
    tile: 'bg-[#FF3B30]',
    title: 'Report a safety problem',
    text: 'For the fastest review, tap Report on the post or profile. For anything urgent, email us too.',
    email: SITE.email.support,
    subject: 'Safety report',
    extra: { to: '/guidelines', label: 'Community guidelines' },
  },
  {
    icon: 'lock',
    tile: 'bg-[#5856D6]',
    title: 'Privacy and your data',
    text: 'Get a copy of your information, correct it, or delete your account permanently.',
    email: SITE.email.privacy,
    subject: 'Privacy request',
    extra: { to: '/privacy', label: 'Privacy Policy' },
  },
  {
    icon: 'copyright',
    tile: 'bg-[#FF2D55]',
    title: 'Copyright and trademarks',
    text: 'Someone posted your photo, video, music or brand without permission.',
    email: SITE.email.copyright,
    subject: 'Copyright notice',
    extra: { to: '/copyright', label: 'How to report' },
  },
  {
    icon: 'building',
    tile: 'bg-[#FF9500]',
    title: 'Business and press',
    text: 'Partnerships, advertising and media enquiries.',
    email: SITE.email.general,
    subject: 'Business enquiry',
  },
];

export function ContactPage() {
  usePageMeta('Contact Realfeed · Help, feedback and requests', `Contact the Realfeed team for help with your account, privacy requests, copyright notices, safety reports and feedback. We reply within ${SITE.replyDays} working days.`);

  return (
    <>
      <section className="flex flex-col gap-sm">
        <p className="font-label text-label-md uppercase text-accent">Contact</p>
        <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">Get in touch</h1>
        <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface-variant">
          Questions, problems or ideas: a real person reads every message. We reply within {SITE.replyDays} working days.
        </p>
        <a href={mailto(SITE.email.general, 'Hello Realfeed')} className="btn-primary mt-xs self-start">
          <Icon name="mail" className="text-[18px]" />
          {SITE.email.general}
        </a>
      </section>

      <ul aria-label="What can we help with?" className="grid grid-cols-1 gap-md md:grid-cols-2">
        {TOPICS.map((topic) => (
          <li key={topic.title} className="card flex flex-col gap-sm p-lg">
            <span className={`flex h-[34px] w-[34px] items-center justify-center rounded-[8px] text-white ${topic.tile}`}>
              <Icon name={topic.icon} className="text-[18px]" />
            </span>
            <h2 className="font-title text-title-md text-on-surface">{topic.title}</h2>
            <p className="flex-1 text-pretty font-body text-body-md text-on-surface-variant">{topic.text}</p>
            <div className="flex flex-wrap items-center gap-x-md gap-y-xs pt-xs">
              <a href={mailto(topic.email, topic.subject)} className="chip-btn">
                <Icon name="mail" className="text-[14px]" />
                Email us
              </a>
              {topic.extra && (
                <Link to={topic.extra.to} className="text-link inline-flex items-center gap-1 font-label text-label-md">
                  {topic.extra.label}
                  <Icon name="chevron_right" className="text-[14px]" />
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>

      <section aria-labelledby="grievance-heading" className="card-section">
        <div className="flex items-center gap-sm">
          <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[8px] bg-[#8E8E93] text-white">
            <Icon name="scale" className="text-[18px]" />
          </span>
          <h2 id="grievance-heading" className="font-title text-title-lg text-on-surface">
            Grievance Officer (India)
          </h2>
        </div>
        <p className="max-w-prose text-pretty font-body text-body-md text-on-surface-variant">
          Under India’s Information Technology Rules, 2021 and the Digital Personal Data Protection Act, 2023, you can send complaints about content or your personal information to our Grievance Officer. We acknowledge complaints within 24 hours and aim to resolve them within 15 days.
        </p>
        <dl className="divide-y divide-outline-variant">
          <div className="flex min-h-[48px] flex-wrap items-center gap-x-sm py-sm">
            <dt className="w-24 shrink-0 font-body text-body-md text-on-surface-variant">Name</dt>
            <dd className="font-body text-body-md text-on-surface">{SITE.grievanceOfficer}</dd>
          </div>
          <div className="flex min-h-[48px] flex-wrap items-center gap-x-sm py-sm">
            <dt className="w-24 shrink-0 font-body text-body-md text-on-surface-variant">Email</dt>
            <dd className="min-w-0 break-words font-body text-body-md">
              <a href={mailto(SITE.email.grievance, 'Grievance')} className="link-accent font-body">{SITE.email.grievance}</a>
            </dd>
          </div>
          <div className="flex min-h-[48px] flex-wrap items-center gap-x-sm py-sm">
            <dt className="w-24 shrink-0 font-body text-body-md text-on-surface-variant">Country</dt>
            <dd className="font-body text-body-md text-on-surface">{SITE.country}</dd>
          </div>
        </dl>
      </section>

      <div className="card flex items-start gap-sm p-md">
        <Icon name="verified_user" className="mt-0.5 text-[18px] text-on-surface" />
        <p className="text-pretty font-body text-body-md text-on-surface">
          We will never ask for your password or sign-in code, by email, message or phone. If someone does, do not share it, and tell us.
        </p>
      </div>

      <div className="card flex items-start gap-sm p-md">
        <Icon name="warning" className="mt-0.5 text-[18px] text-error" />
        <p className="text-pretty font-body text-body-md text-on-surface">
          If someone is in immediate danger, call your local emergency number (112 in India) first.
        </p>
      </div>

      <SiteLinksCard title="More from Realfeed" exclude="/contact" />
    </>
  );
}

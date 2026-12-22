import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { SITE, mailto } from '../content/site';
import { SiteLinksCard } from '../components/layout/SiteLinksCard';
import { Icon } from '../components/ui/Icon';
import { LogoMark } from '../components/ui/LogoMark';
import { usePageMeta } from '../hooks/usePageMeta';

const FACTS = [
  { value: SITE.launched, label: 'Launched' },
  { value: SITE.country, label: 'Made in' },
  { value: 'Free', label: 'On web and Android' },
  { value: 'Newest first', label: 'Feed order by default' },
];

const FEATURES = [
  { icon: 'photo_library', tile: 'bg-[#FF2D55]', title: 'Photos', text: 'Share camera-roll favourites as they are, one photo or a few together.' },
  { icon: 'reels', tile: 'bg-[#FF9500]', title: 'Reels', text: 'Short videos, unfiltered, in a full-screen feed.' },
  { icon: 'stories', tile: 'bg-[#AF52DE]', title: 'Stories', text: 'Moments that last 24 hours, with polls, questions and stickers.' },
  { icon: 'music_note', tile: 'bg-[#34C759]', title: 'Songs', text: 'Share the song on repeat and what it means to you.' },
  { icon: 'ballot', tile: 'bg-[#007AFF]', title: 'Thoughts and polls', text: 'Say what is on your mind, or ask your people to vote.' },
  { icon: 'messages', tile: 'bg-[#32ADE6]', title: 'Messages and calls', text: 'Private chats, plus voice and video calls with friends.' },
  { icon: 'calendar_today', tile: 'bg-[#5856D6]', title: 'Scheduling', text: 'Plan posts, reels and stories to go live at the time you choose.' },
  { icon: 'lock', tile: 'bg-[#8E8E93]', title: 'Your controls', text: 'Private account, hidden like counts and a newest-first feed.' },
];

const VALUES = [
  { icon: 'sparkles', title: 'Real over perfect', text: 'Realfeed is for the everyday photo, the unfinished thought and the song you cannot stop playing, not for staged perfection.' },
  { icon: 'eco', title: 'Calm, not addictive', text: 'Your feed shows the newest posts first by default, and you can hide like counts, so you can catch up and get on with your day.' },
  { icon: 'verified_user', title: 'Your privacy matters', text: 'We do not sell your personal information. Messages are private, and admins cannot read them.' },
  { icon: 'heart_handshake', title: 'Kind and safe', text: 'Clear community guidelines, easy reporting and real people reviewing reports.' },
];

export function AboutPage() {
  const { user } = useAuth();
  usePageMeta('About Realfeed · Social app for real photos, reels & moments', 'Realfeed is a free social app from India for sharing real photos, reels, stories, songs and thoughts with the people you know.');

  return (
    <>
      <section className="card flex flex-col gap-lg overflow-hidden p-lg md:p-xl">
        <div className="flex flex-col gap-sm">
          <LogoMark className="h-10 w-auto self-start" />
          <p className="pt-xs font-label text-label-md uppercase text-accent">About {SITE.name}</p>
          <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-display-lg">Less perfect. More personal.</h1>
          <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface-variant">
            {SITE.name} is a social app for sharing real moments, camera-roll photos, reels, stories, songs and thoughts with the people you actually know. It is free on the web at {SITE.domain} and on Android.
          </p>
        </div>
        <div className="flex flex-wrap gap-sm">
          {user ? (
            <Link to="/" className="btn-primary">
              Open your feed
              <Icon name="arrow_forward" className="text-[18px]" />
            </Link>
          ) : (
            <>
              <Link to="/signup" className="btn-primary">
                Create an account
                <Icon name="arrow_forward" className="text-[18px]" />
              </Link>
              <Link to="/explore" className="btn-secondary">
                Explore Realfeed
              </Link>
            </>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-sm md:grid-cols-4">
          {FACTS.map((fact) => (
            <div key={fact.label} className="flex flex-col gap-0.5 rounded-[14px] bg-surface-secondary p-md">
              <dt className="order-2 font-body text-body-sm text-on-surface-variant">{fact.label}</dt>
              <dd className="order-1 font-title text-title-lg text-on-surface">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="features-heading" className="card-section">
        <h2 id="features-heading" className="font-title text-title-lg text-on-surface">
          What you can do on {SITE.name}
        </h2>
        <ul className="grid grid-cols-1 gap-x-lg gap-y-md sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="flex items-start gap-sm">
              <span className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[8px] text-white ${feature.tile}`}>
                <Icon name={feature.icon} className="text-[18px]" />
              </span>
              <span className="min-w-0">
                <span className="block font-label text-label-lg text-on-surface">{feature.title}</span>
                <span className="block text-pretty font-body text-body-md text-on-surface-variant">{feature.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="values-heading" className="card-section">
        <h2 id="values-heading" className="font-title text-title-lg text-on-surface">
          What we believe
        </h2>
        <ul className="grid grid-cols-1 gap-sm md:grid-cols-2">
          {VALUES.map((value) => (
            <li key={value.title} className="flex flex-col gap-xs rounded-[14px] border border-outline-variant p-md">
              <Icon name={value.icon} className="text-[22px] text-on-surface" />
              <span className="font-title text-title-md text-on-surface">{value.title}</span>
              <span className="text-pretty font-body text-body-md text-on-surface-variant">{value.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="team-heading" className="card-section">
        <h2 id="team-heading" className="font-title text-title-lg text-on-surface">
          Who runs {SITE.name}
        </h2>
        <p className="max-w-prose text-pretty font-body text-body-lg text-on-surface-variant">
          {SITE.name} is an independent social app built and run by {SITE.operator === SITE.name ? 'a small team' : SITE.operator} in {SITE.country}. It launched in {SITE.launched}, and we keep improving it based on what people ask for.
        </p>
        <dl className="divide-y divide-outline-variant">
          <div className="flex min-h-[48px] items-center gap-sm py-sm">
            <Icon name="mail" className="text-[18px] text-on-surface-variant" />
            <dt className="w-24 shrink-0 font-body text-body-md text-on-surface-variant">Email</dt>
            <dd className="min-w-0 break-words font-body text-body-md">
              <a href={mailto(SITE.email.general, 'Hello Realfeed')} className="link-accent font-body">{SITE.email.general}</a>
            </dd>
          </div>
          <div className="flex min-h-[48px] items-center gap-sm py-sm">
            <Icon name="public" className="text-[18px] text-on-surface-variant" />
            <dt className="w-24 shrink-0 font-body text-body-md text-on-surface-variant">Website</dt>
            <dd className="font-body text-body-md text-on-surface">{SITE.domain}</dd>
          </div>
          <div className="flex min-h-[48px] items-center gap-sm py-sm">
            <Icon name="location_on" className="text-[18px] text-on-surface-variant" />
            <dt className="w-24 shrink-0 font-body text-body-md text-on-surface-variant">Based in</dt>
            <dd className="font-body text-body-md text-on-surface">{SITE.country}</dd>
          </div>
        </dl>
        <Link to="/contact" className="btn-secondary self-start">
          Contact us
          <Icon name="arrow_forward" className="text-[18px]" />
        </Link>
      </section>

      <SiteLinksCard title="More from Realfeed" exclude="/about" />
    </>
  );
}

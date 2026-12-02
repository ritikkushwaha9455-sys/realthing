import { supabase } from './supabase';
import { uuid } from './uuid';

// Privacy-friendly visit counting for the admin dashboard:
// a random browser id (no name, no IP, no cookies), the page type, where the visit came from, and the device type.

const VISITOR_KEY = 'realfeed.visitor';
const SOURCE_SENT_KEY = 'realfeed.source-sent';

type Page =
  | 'home' | 'login' | 'signup' | 'verify' | 'reset' | 'profile' | 'my_profile'
  | 'post' | 'settings' | 'notifications' | 'guidelines' | 'explore' | 'reels' | 'messages' | 'story' | 'other';

function visitorId(): string {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = uuid();
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return uuid();
  }
}

function pageFor(pathname: string): Page | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path.startsWith('/admin')) return null; // don't count the admin's own dashboard visits
  if (path === '/') return 'home';
  if (path === '/login') return 'login';
  if (path === '/signup') return 'signup';
  if (path === '/verify') return 'verify';
  if (path === '/forgot-password') return 'reset';
  if (path === '/profile') return 'my_profile';
  if (path.startsWith('/u/')) return 'profile';
  if (path.startsWith('/post/')) return 'post';
  if (path === '/settings') return 'settings';
  if (path === '/notifications') return 'notifications';
  if (path === '/guidelines') return 'guidelines';
  if (path === '/explore') return 'explore';
  if (path === '/reels') return 'reels';
  if (path.startsWith('/messages')) return 'messages';
  if (path.startsWith('/stories/')) return 'story';
  return 'other';
}

/** Where the visit came from (e.g. "google.com"), only for the first page of a browser session. */
function source(): string {
  try {
    if (sessionStorage.getItem(SOURCE_SENT_KEY)) return 'direct';
    sessionStorage.setItem(SOURCE_SENT_KEY, '1');
    if (!document.referrer) return 'direct';
    const host = new URL(document.referrer).hostname.replace(/^www\./, '').toLowerCase();
    if (!host || host === window.location.hostname) return 'direct';
    if (host.includes('instagram')) return 'instagram.com';
    if (host.includes('facebook') || host === 'm.facebook.com' || host === 'l.facebook.com') return 'facebook.com';
    if (host.includes('whatsapp')) return 'whatsapp.com';
    if (host === 't.co' || host.includes('twitter') || host === 'x.com') return 'x.com';
    if (host.startsWith('google.')) return 'google.com';
    return host.slice(0, 80);
  } catch {
    return 'direct';
  }
}

function device(): 'mobile' | 'tablet' | 'desktop' {
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
  if (/Mobi|Android|iPhone/i.test(ua)) return 'mobile';
  return 'desktop';
}

export function trackPageView(pathname: string) {
  const page = pageFor(pathname);
  if (!page) return;
  if (navigator.doNotTrack === '1') return; // respect "Do Not Track"
  void supabase
    .rpc('track_view', { p_visitor: visitorId(), p_page: page, p_source: source(), p_device: device() })
    .then(({ error }) => {
      if (error) console.debug('Visit not counted', error.message);
    });
}

// Who runs Realfeed and how to reach them. Shown on the About, Contact, Privacy, Terms and Copyright pages.
// Change these lines if your details change; every page picks them up.

export const SITE = {
  name: 'Realfeed',
  domain: 'realfeed.sbs',
  url: 'https://realfeed.sbs',
  /** The person or business that runs Realfeed (shown as "operated by"). */
  operator: 'Realfeed',
  /** Grievance Officer under India's IT Rules, 2021. Put a person's full name here if you have one. */
  grievanceOfficer: 'Realfeed Grievance Officer',
  country: 'India',
  launched: '2026',
  /** One inbox is enough: every address below can be the same. Mail to it must reach someone. */
  email: {
    general: 'hello@realfeed.sbs',
    support: 'hello@realfeed.sbs',
    privacy: 'hello@realfeed.sbs',
    copyright: 'hello@realfeed.sbs',
    grievance: 'hello@realfeed.sbs',
  },
  /** Working days within which we aim to reply. */
  replyDays: 2,
};

/** Date shown as "Last updated" on the Privacy, Terms and Copyright pages. Change it when you edit them. */
export const LEGAL_UPDATED = 'December 21, 2026';

/** Links shown in the footer and in Settings, in this order. */
export const SITE_LINKS = [
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
  { to: '/privacy', label: 'Privacy Policy' },
  { to: '/terms', label: 'Terms of Service' },
  { to: '/copyright', label: 'Copyright' },
  { to: '/guidelines', label: 'Community guidelines' },
] as const;

/** A mailto: link with a ready subject line. */
export function mailto(address: string, subject: string) {
  return `mailto:${address}?subject=${encodeURIComponent(subject)}`;
}

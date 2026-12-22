// Privacy Policy, Terms of Service and Copyright policy, shown on /privacy, /terms and /copyright.
// This is your platform's policy: keep it in sync with how Realfeed actually works, and change LEGAL_UPDATED
// in site.ts when you edit it. Text can hold links written as [label](/path) or [label](mailto:…) and **bold**.

import { LEGAL_UPDATED, SITE } from './site';

export type LegalBlock = string | string[];
export type LegalSection = { id: string; title: string; blocks: LegalBlock[] };
export type LegalDoc = {
  key: 'privacy' | 'terms' | 'copyright';
  path: string;
  eyebrow: string;
  title: string;
  metaTitle: string;
  description: string;
  intro: string;
  updated: string;
  sections: LegalSection[];
};

const e = SITE.email;
/** "an independent team" until a person or company name is set as the operator in site.ts. */
const runBy = SITE.operator === SITE.name ? 'an independent team' : SITE.operator;
const link = (address: string) => `[${address}](mailto:${address})`;

export const PRIVACY: LegalDoc = {
  key: 'privacy',
  path: '/privacy',
  eyebrow: 'Your data',
  title: 'Privacy Policy',
  metaTitle: 'Privacy Policy · Realfeed',
  description: 'What information Realfeed collects, why, who can see it, and the choices you have.',
  intro: `This policy explains what information ${SITE.name} collects when you use ${SITE.domain} and the ${SITE.name} Android app, why we collect it, who can see it, and the choices you have. We have kept it in plain language. If anything is unclear, write to us at ${link(e.privacy)}.`,
  updated: LEGAL_UPDATED,
  sections: [
    {
      id: 'who-we-are',
      title: 'Who we are',
      blocks: [
        `${SITE.name} is a social app for sharing real photos, reels, stories, songs and thoughts with the people you know. It is run by ${runBy} in ${SITE.country}. In this policy, "${SITE.name}", "we" and "us" mean the operator of ${SITE.name}, and "you" means anyone who visits or uses it.`,
        `We are responsible for the personal information described here (under India's Digital Personal Data Protection Act, 2023, we are the "Data Fiduciary").`,
      ],
    },
    {
      id: 'information-you-give-us',
      title: 'Information you give us',
      blocks: [
        [
          '**Account details:** your email address, password, name and username. Your password is stored only as a secure scrambled form (a hash) by our sign-in provider, so nobody at Realfeed can see it. If you sign in with Google, we receive your name, email address and profile photo from Google.',
          '**Profile:** your display name, bio, location (only if you type one), profile photo, and whether your account is public or private.',
          '**What you share:** posts, photos, reels and other videos, songs, thoughts, polls and poll votes, stories with their stickers, replies, questions and votes, comments, likes, saved posts and the people you follow.',
          '**Messages and calls:** the messages, photos and files you send in chats, and a record of voice and video calls (who called whom, when and for how long). Call audio and video go directly between devices where possible and are never recorded by us.',
          '**Scheduled content:** posts, reels and stories you schedule, with the time you chose, until they are shared.',
          '**Verification requests:** the category, details and links you send when you ask for a verified badge.',
          '**Reports and emails:** what you tell us when you report something or write to us.',
        ],
      ],
    },
    {
      id: 'information-collected-automatically',
      title: 'Information collected automatically',
      blocks: [
        [
          '**Visit counts:** a random ID saved in your browser, the type of page you opened, the website you came from, the kind of device (phone, tablet or computer) and the date. We use this only to count visitors. It does not include your name.',
          '**Views:** who viewed your story (shown to you) and how many times posts are viewed.',
          '**Security logs:** our hosting and sign-in providers record IP addresses, browser type and the time of sign-ins and requests, to keep accounts safe and stop abuse.',
          '**Notifications:** if you turn on push notifications, a notification address for your browser or phone.',
          '**Settings on your device:** your light or dark theme, whether to keep you signed in, and app files saved so Realfeed opens quickly and works offline.',
        ],
      ],
    },
    {
      id: 'how-we-use-it',
      title: 'How we use your information',
      blocks: [
        [
          'To run Realfeed: show your posts to the people you choose, deliver messages, calls and notifications, and publish scheduled content at the time you picked.',
          'To keep Realfeed safe: find spam, fake accounts and abuse, review reports, and enforce our [Terms of Service](/terms) and [Community guidelines](/guidelines).',
          'To send emails you need, such as sign-in codes and password resets, and the weekly digest if you turn it on.',
          'To understand how Realfeed is used, using totals and trends, so we can fix problems and improve it.',
          'To show ads (see "Advertising and cookies" below).',
          'To follow the law and respond to valid legal requests.',
        ],
        '**We do not sell your personal information.**',
      ],
    },
    {
      id: 'who-can-see-it',
      title: 'Who can see your information',
      blocks: [
        [
          '**Public accounts:** your profile, posts, reels and comments can be seen by anyone, including people who are not signed in, and may appear in search engines such as Google.',
          '**Private accounts:** your posts are seen only by followers you approve. Your name, username, profile photo and bio stay visible to everyone so people can find you.',
          '**Stories** disappear from Realfeed after 24 hours. You can see who viewed them.',
          '**Messages** are seen only by the people in the conversation. Our admin dashboard shows message totals only, never message text or photos. Messages travel over an encrypted connection and are stored on encrypted servers, but they are not end-to-end encrypted.',
          '**Realfeed admins:** a small number of administrators can see accounts, posts, comments and stories, edit or remove them, and keep a record of what was deleted or changed. They do this to handle reports and keep Realfeed safe.',
          '**Service providers and authorities:** the companies listed below, and police, courts or government bodies when the law requires it.',
        ],
      ],
    },
    {
      id: 'service-providers',
      title: 'Companies that help us run Realfeed',
      blocks: [
        'We use these service providers. They handle information for us under their own privacy terms, and some of them store it outside India:',
        [
          '**Supabase:** database, sign-in, file storage and live updates.',
          '**Cloudflare:** storage and fast delivery of photos and videos.',
          '**GitHub Pages:** hosts the website.',
          '**Google:** Sign in with Google, and Google AdSense ads.',
          '**Resend:** sends our emails.',
          '**Browser and phone makers** (such as Google, Apple, Mozilla and Microsoft): deliver push notifications.',
          '**Call relay servers:** pass call audio and video along when two devices cannot connect directly.',
        ],
      ],
    },
    {
      id: 'advertising-and-cookies',
      title: 'Advertising and cookies',
      blocks: [
        'Realfeed shows ads from Google AdSense. Google and its partners may use cookies or similar technology to show you ads based on your visits to this and other websites. You can learn how Google uses this information at [Google’s partner sites policy](https://policies.google.com/technologies/partner-sites), and turn off personalised ads at [Google My Ad Center](https://myadcenter.google.com) or [aboutads.info](https://www.aboutads.info/choices).',
        'Realfeed itself does not use advertising cookies. Our visit counter uses a random ID in your browser’s storage, not a cookie. Keeping you signed in and remembering your theme also use your browser’s storage. You can clear it at any time in your browser settings, which signs you out.',
      ],
    },
    {
      id: 'how-long-we-keep-it',
      title: 'How long we keep information',
      blocks: [
        [
          'Your account information and content are kept while your account exists.',
          'When you delete a post, comment or story, it is removed from Realfeed straight away.',
          'We keep a record of deleted and edited content, including a copy of it, for as long as we need it to handle reports, appeals, safety problems and legal requests.',
          'A paused account is kept until you log in again or ask us to delete it.',
          'When an account is deleted, the account and the content linked to it are removed from Realfeed. Copies may stay in backups and safety records for a limited time.',
        ],
      ],
    },
    {
      id: 'your-choices',
      title: 'Your choices and rights',
      blocks: [
        [
          'Edit your profile, and delete your posts, comments and stories, at any time.',
          'Make your account private, choose who can message you, hide like counts, and turn notifications and the weekly digest on or off in [Settings](/settings).',
          'Pause your account in Settings. Log in again any time to bring it back.',
          `To delete your account permanently, or to get a copy of your information or correct it, email ${link(e.privacy)} from the email address on your account. We will confirm it is you and act within 30 days.`,
        ],
        `Under India's Digital Personal Data Protection Act, 2023, you can ask to see, correct or erase your personal information, withdraw your consent, have a grievance dealt with, and nominate someone to act for you. If you live in another country, you may have similar rights, and we will honour them.`,
      ],
    },
    {
      id: 'children',
      title: 'Children',
      blocks: [
        'Realfeed is not for children under 13. If you are under 18, you may use Realfeed only with the permission of a parent or guardian. If we learn that a child under 13 has an account, we will delete it. Parents and guardians can contact us about a child’s account at any time.',
      ],
    },
    {
      id: 'security',
      title: 'How we protect your information',
      blocks: [
        'Realfeed uses encrypted connections (HTTPS), stores passwords only as secure hashes, and uses database rules so people can see only what they are allowed to see. Admin access is limited to a few people. No system is perfectly secure, so please use a strong password you do not use anywhere else, and tell us straight away if you think your account has been misused.',
      ],
    },
    {
      id: 'changes',
      title: 'Changes to this policy',
      blocks: [
        'If we change this policy, we will update the date at the top of this page. If the change is important, we will also tell you in the app or by email before it takes effect.',
      ],
    },
    {
      id: 'contact',
      title: 'Contact us and Grievance Officer',
      blocks: [
        `Questions or requests about your privacy: ${link(e.privacy)}.`,
        `Grievance Officer: ${SITE.grievanceOfficer}, ${link(e.grievance)}. We acknowledge complaints within 24 hours and aim to resolve them within 15 days.`,
      ],
    },
  ],
};

export const TERMS: LegalDoc = {
  key: 'terms',
  path: '/terms',
  eyebrow: 'The rules',
  title: 'Terms of Service',
  metaTitle: 'Terms of Service · Realfeed',
  description: 'The rules for using Realfeed: your account, your content, what is not allowed, and our responsibilities.',
  intro: `These terms are the agreement between you and ${SITE.name} for using ${SITE.domain} and the ${SITE.name} Android app. Please read them, together with our [Privacy Policy](/privacy) and [Community guidelines](/guidelines).`,
  updated: LEGAL_UPDATED,
  sections: [
    {
      id: 'agreement',
      title: 'Agreeing to these terms',
      blocks: [
        `By creating an account or using ${SITE.name}, you agree to these Terms of Service, our Privacy Policy and our Community guidelines. If you do not agree, please do not use ${SITE.name}. ${SITE.name} is run by ${runBy} in ${SITE.country}.`,
      ],
    },
    {
      id: 'who-can-use',
      title: 'Who can use Realfeed',
      blocks: [
        [
          'You must be at least 13 years old. If you are under 18, you need the permission of a parent or guardian.',
          'You must not be barred from using services like Realfeed under the law that applies to you, and we must not have removed you from Realfeed before.',
          'Each account is for one person. Use your real details, and do not create accounts to mislead people.',
        ],
      ],
    },
    {
      id: 'your-account',
      title: 'Your account',
      blocks: [
        [
          'Keep your password private. You are responsible for what happens on your account.',
          `If you think someone else has used your account, change your password and tell us at ${link(e.support)}.`,
          'Usernames can be changed only a limited number of times. We may take back a username that pretends to be someone else, uses someone’s trademark, or is not being used.',
          'Do not sell, rent or give away your account.',
        ],
      ],
    },
    {
      id: 'your-content',
      title: 'Your content',
      blocks: [
        'You own the photos, videos, songs, words and other things you post on Realfeed.',
        'So that Realfeed can work, you give us a non-exclusive, worldwide, royalty-free licence to store, copy, show, resize, compress and share your content, only to run, protect and improve Realfeed and to show it to the people you choose. This licence ends when you delete the content, except for copies other people have already shared, copies in backups for a limited time, and records we must keep for safety or legal reasons.',
        'You promise that you have the right to share everything you post, including music, and the permission of people who appear in your photos and videos where it is needed.',
      ],
    },
    {
      id: 'not-allowed',
      title: 'What you must not do',
      blocks: [
        [
          'Break the law, or our [Community guidelines](/guidelines).',
          'Bully, harass, threaten or spread hate against anyone.',
          'Post sexual content involving anyone under 18. We remove it, ban the account and report it to the authorities.',
          'Pretend to be another person, brand or organisation.',
          'Post someone’s private information, such as their phone number or address, without their permission.',
          'Use someone else’s copyrighted work or trademark without permission (see our [Copyright policy](/copyright)).',
          'Send spam, buy or fake likes and followers, or use bots.',
          'Collect other people’s information, or copy Realfeed content with automated tools, without our written permission.',
          'Upload viruses, try to break into accounts or our systems, or overload Realfeed.',
        ],
      ],
    },
    {
      id: 'messages-calls-scheduling',
      title: 'Messages, calls and scheduled posts',
      blocks: [
        [
          'Be respectful in messages and calls. Do not record a call without the other person’s permission where the law requires it.',
          'When you schedule a post, reel or story, you are responsible for it when it goes live. We may not publish it if it breaks these terms, or if a technical problem stops it. We try to publish at the time you chose, but cannot promise the exact minute.',
        ],
      ],
    },
    {
      id: 'verification',
      title: 'Verified badges',
      blocks: [
        'We decide who gets a verified badge, and we may remove it at any time. A badge shows that an account is who it says it is. It does not mean we support or recommend that account.',
      ],
    },
    {
      id: 'moderation',
      title: 'Removing content and accounts',
      blocks: [
        'We may remove content, limit features, or suspend or delete an account that breaks these terms or the law, or that puts people or Realfeed at risk. We may do this without warning when we need to act quickly. We keep a record of these actions.',
        `If you think we made a mistake, email ${link(e.support)} and we will look at it again.`,
        'You can stop using Realfeed at any time. You can pause your account in Settings, or ask us to delete it.',
      ],
    },
    {
      id: 'ads-and-links',
      title: 'Ads and other websites',
      blocks: [
        'Realfeed is free and shows ads. We are not responsible for the products or services in ads, or for other websites that posts and profiles link to.',
      ],
    },
    {
      id: 'our-brand',
      title: 'Realfeed’s name, logo and app',
      blocks: [
        `The ${SITE.name} name, logo, design, text and code belong to ${SITE.operator}. Do not use them without our written permission, except to link to ${SITE.domain}. If you send us ideas or feedback, we may use them without paying you.`,
      ],
    },
    {
      id: 'changes-to-service',
      title: 'Changes to Realfeed',
      blocks: [
        'We may add, change or remove features. Realfeed may sometimes be unavailable for maintenance or because of problems. If we decide to close Realfeed, we will try to tell you in advance so you can save your content.',
      ],
    },
    {
      id: 'disclaimers',
      title: 'Disclaimers',
      blocks: [
        'Realfeed is provided "as is". Posts are written by users, not by us, and we do not promise they are true or accurate. You use Realfeed at your own risk.',
      ],
    },
    {
      id: 'liability',
      title: 'Limits on our liability',
      blocks: [
        'As far as the law allows, we are not responsible for indirect losses, such as lost profits, lost data or damage to reputation. Our total responsibility to you for any claim is limited to ₹1,000 or the amount you paid us in the last 12 months, whichever is more. Nothing in these terms limits responsibility that the law does not allow us to limit.',
        'If someone makes a claim against us because of content you posted or because you broke these terms, you agree to cover the reasonable costs of that claim.',
      ],
    },
    {
      id: 'law',
      title: 'Law and disputes',
      blocks: [
        `These terms are governed by the laws of India. If you have a problem with Realfeed, please email ${link(e.general)} first so we can try to fix it. If we cannot, the courts of India will decide the dispute.`,
      ],
    },
    {
      id: 'changes',
      title: 'Changes to these terms',
      blocks: [
        'We may update these terms. We will change the date at the top of this page, and tell you about important changes in the app or by email. If you keep using Realfeed after a change, you accept the new terms.',
      ],
    },
    {
      id: 'contact',
      title: 'Contact',
      blocks: [`Questions about these terms: ${link(e.general)}. You can also visit our [Contact page](/contact).`],
    },
  ],
};

export const COPYRIGHT: LegalDoc = {
  key: 'copyright',
  path: '/copyright',
  eyebrow: 'Respect for creators',
  title: 'Copyright policy',
  metaTitle: 'Copyright policy · Realfeed',
  description: 'Who owns what on Realfeed, and how to report content that uses your work without permission.',
  intro: `Creators should be credited and protected. This page explains who owns what on ${SITE.name}, how to report content that uses your work without permission, and what happens after you report it.`,
  updated: LEGAL_UPDATED,
  sections: [
    {
      id: 'realfeed-content',
      title: 'Realfeed’s own content',
      blocks: [
        `© ${SITE.launched} ${SITE.name}. All rights reserved. The ${SITE.name} name and logo, the look of the app, and its text and code belong to ${SITE.operator}. Please do not copy them, reuse them or present them as your own without our written permission. Linking to ${SITE.domain} is always fine.`,
      ],
    },
    {
      id: 'your-content',
      title: 'Your content belongs to you',
      blocks: [
        'You keep the rights to what you post. You give Realfeed only the licence it needs to show your content, as explained in our [Terms of Service](/terms).',
      ],
    },
    {
      id: 'only-post-your-own',
      title: 'Only post what you have the right to share',
      blocks: [
        [
          'Share photos and videos you made, or that you have permission to use.',
          'Add songs only when you have the right to share them.',
          'Giving credit to the creator does not by itself give you permission to use their work.',
          'Some limited uses, such as short quotes for review or news reporting, may be allowed under copyright law ("fair dealing" in India). If you are unsure, ask the owner first.',
        ],
      ],
    },
    {
      id: 'report',
      title: 'Report copyright infringement',
      blocks: [
        `If you own a work, or are allowed to act for the owner, and you think content on Realfeed uses it without permission, email ${link(e.copyright)} with:`,
        [
          'Your full name, and your email address or phone number.',
          'A description of your work, or a link to it.',
          'The link to each post, reel, story or profile on Realfeed you are reporting.',
          'This statement: "I believe in good faith that this use of my work is not allowed by me, my agent or the law."',
          'This statement: "The information in this notice is accurate, and I am the owner of the work or am allowed to act for the owner."',
          'Your signature (typing your full name is fine).',
        ],
        'We review notices under India’s Copyright Act, 1957 and Information Technology Act, 2000, and accept notices in the same form as the US Digital Millennium Copyright Act (DMCA).',
      ],
    },
    {
      id: 'what-happens-next',
      title: 'What happens next',
      blocks: [
        'If your notice is complete, we will remove the content or block access to it, usually within 2 working days. We will tell the person who posted it, and we may give them your name and email so they can reply to you.',
      ],
    },
    {
      id: 'counter-notice',
      title: 'If your content was removed by mistake',
      blocks: [
        `If you believe we removed your content by mistake, or you have permission to use the work, email ${link(e.copyright)} with the link to the content, why you believe it should come back, your full name and contact details, and a statement that the information is accurate. We may put the content back unless the person who reported it tells us they have started a court case.`,
      ],
    },
    {
      id: 'repeat-infringers',
      title: 'Repeat infringers',
      blocks: ['We remove the accounts of people who use other people’s work without permission again and again.'],
    },
    {
      id: 'trademarks',
      title: 'Trademarks and fake brand accounts',
      blocks: [
        `To report an account that misuses your brand name or logo, email ${link(e.copyright)} with your trademark details (such as the registration number and country) and links to the content.`,
      ],
    },
    {
      id: 'false-claims',
      title: 'False claims',
      blocks: [
        'Please send a notice only if you own the work or are allowed to act for the owner. False or abusive notices may have legal consequences, and we may ignore them.',
      ],
    },
  ],
};

export const LEGAL_DOCS = { privacy: PRIVACY, terms: TERMS, copyright: COPYRIGHT } as const;

// GitHub Pages only serves real files. A single-page app therefore 404s when
// someone refreshes /settings or opens a shared /u/handle link.
// This script fixes that after `vite build`:
//   1. every static route gets its own folder with an index.html (HTTP 200 on refresh),
//      with the right <title>, description and Open Graph tags for that page;
//   2. 404.html is a copy of the app, so dynamic routes (/u/:handle, /post/:id)
//      and unknown URLs still load the app, which then shows the right page;
//   3. sitemap.xml lists the public pages;
//   4. sw.js gets this build's id, so installed apps notice the new version.

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const SITE_URL = 'https://realfeed.sbs';
const DIST = process.env.DIST_DIR || 'dist';

const ROUTES = [
  { path: 'login', title: 'Log in · realfeed.', description: 'Log in to realfeed. A familiar place. A fresh perspective.', sitemap: true },
  { path: 'signup', title: 'Create account · realfeed.', description: 'Join realfeed. Create your space for candid moments and honest thoughts.', sitemap: true },
  { path: 'verify', title: 'Check your inbox · realfeed.', description: 'Enter the code we emailed you to continue.', noindex: true },
  { path: 'forgot-password', title: 'Reset password · realfeed.', description: 'Get a code to set a new realfeed. password.', noindex: true },
  { path: 'profile', title: 'My profile · realfeed.', description: 'Your moments, thoughts and saved posts on realfeed.', noindex: true },
  { path: 'settings', title: 'Settings · realfeed.', description: 'Manage your identity, privacy, and how realfeed. feels.', noindex: true },
  { path: 'notifications', title: 'Activity · realfeed.', description: 'Likes, replies, follows and follow requests.', noindex: true },
  { path: 'scheduled', title: 'Scheduled content · realfeed.', description: 'Posts, reels and stories you scheduled.', noindex: true },
  { path: 'admin', title: 'Dashboard · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/login', title: 'Admin login · Realfeed', description: 'Sign in to the Realfeed admin dashboard.', noindex: true },
  { path: 'admin/dashboard', title: 'Dashboard · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/analytics', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/users', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/posts', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/reels', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/stories', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/comments', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/messages', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/notifications', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/follows', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/usage', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/reports', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/verification', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/history', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'admin/settings', title: 'Admin · realfeed.', description: 'Realfeed admin dashboard.', noindex: true },
  { path: 'messages', title: 'Messages · realfeed.', description: 'Your private messages.', noindex: true },
  { path: 'reels', title: 'Reels · realfeed.', description: 'Short videos from people on realfeed.', sitemap: true },
  { path: 'explore', title: 'Explore · realfeed.', description: 'Find people, photos, reels and thoughts on realfeed.', sitemap: true },
  { path: 'guidelines', title: 'Community guidelines · realfeed.', description: 'How we keep realfeed. real, kind and safe.', sitemap: true },
  { path: 'about', title: 'About Realfeed · Social app for real photos, reels & moments', description: 'Realfeed is a free social app from India for sharing real photos, reels, stories, songs and thoughts with the people you know.', sitemap: true },
  { path: 'contact', title: 'Contact Realfeed · Help, feedback and requests', description: 'Contact the Realfeed team for help with your account, privacy requests, copyright notices, safety reports and feedback.', sitemap: true },
  { path: 'privacy', title: 'Privacy Policy · Realfeed', description: 'What information Realfeed collects, why, who can see it, and the choices you have.', sitemap: true },
  { path: 'terms', title: 'Terms of Service · Realfeed', description: 'The rules for using Realfeed: your account, your content, what is not allowed, and our responsibilities.', sitemap: true },
  { path: 'copyright', title: 'Copyright policy · Realfeed', description: 'Who owns what on Realfeed, and how to report content that uses your work without permission.', sitemap: true },
];

const escapeHtml = (value) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function withMeta(html, { path, title, description, noindex }) {
  const url = `${SITE_URL}/${path}`;
  let out = html
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${escapeHtml(description)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${escapeHtml(title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${escapeHtml(description)}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${escapeHtml(title)}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${escapeHtml(description)}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
    .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
  if (noindex) out = out.replace('</head>', '    <meta name="robots" content="noindex" />\n  </head>');
  return out;
}

const indexHtml = await readFile(join(DIST, 'index.html'), 'utf8');

for (const route of ROUTES) {
  const dir = join(DIST, route.path);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'index.html'), withMeta(indexHtml, route));
}

await writeFile(join(DIST, '404.html'), indexHtml);

const sitemapUrls = ['', ...ROUTES.filter((r) => r.sitemap).map((r) => r.path)];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map((p) => `  <url><loc>${SITE_URL}/${p}</loc></url>`).join('\n')}
</urlset>
`;
await writeFile(join(DIST, 'sitemap.xml'), sitemap);

// Service worker version = hash of the built index.html (which names every hashed asset file).
const buildId = createHash('sha256').update(indexHtml).digest('hex').slice(0, 12);
const swPath = join(DIST, 'sw.js');
const sw = await readFile(swPath, 'utf8').catch(() => null);
if (sw) await writeFile(swPath, sw.replace('__BUILD_ID__', buildId));

console.log(`postbuild: wrote ${ROUTES.length} route pages, 404.html, sitemap.xml and sw.js (build ${buildId})`);

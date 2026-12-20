# realfeed.

Less perfect. More personal. A calm social feed for real moments, thoughts, photos, reels, songs and polls.

- **Live site:** https://realfeed.sbs
- **Repository:** `ritikkushwaha9455-sys/realthing` (private)
- **Design source:** Google Stitch export (6 screens), recreated 1:1 with the Stitch design tokens

---

## 1. How it fits together

| Part | What it does | Where it runs |
| --- | --- | --- |
| **Frontend** (this repo) | React 18 + TypeScript + Vite + Tailwind CSS + React Router | **GitHub Pages** (static files only) |
| **Supabase** | Login, database (Postgres + Row Level Security), file storage | Supabase cloud |
| **Resend** | Sends login codes (through Supabase SMTP) and the weekly digest | Resend cloud |
| **Weekly digest** | Edge Function + scheduled job | Supabase (not GitHub Pages) |

GitHub Pages cannot run server code. It doesn't need to: the browser talks to Supabase directly, and the database's Row Level Security rules decide what each person may read or change.

**Keys and secrets**

- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are *public by design*: they end up in the website's JavaScript. They are still kept out of git (as GitHub secrets) for tidiness.
- **Never** put the Supabase `service_role`/secret key, the Resend API key or the cron secret in this repo or in any `VITE_` variable. They only live in Supabase (Edge Function secrets / Vault).


## Quick start (the easy way)

Everything that can be automated is in three commands. Run them in the VS Code terminal (PowerShell) inside the project folder:

```powershell
npm install                 # once
npm run setup:supabase      # database, login emails (Resend), templates, Google, weekly digest, .env
npm run images              # saves the two Stitch photos into public/images
npm run deploy              # GitHub secrets, Pages, custom domain, push, deploy, DNS check
```

The scripts ask for what they need and explain each step. Safe to run again: finished steps are skipped or updated.

What only you can do (it needs your own logins):

1. Create the Supabase project and an **access token** (supabase.com/dashboard/account/tokens).
2. Create a **Resend API key**, and add the DNS records Resend shows for `realfeed.sbs` (resend.com → Domains).
3. *(Optional)* Create the **Google OAuth client** (section 7).
4. Install the **GitHub CLI** once: `winget install --id GitHub.cli` (then open a new terminal).
5. Add the **DNS records** for GitHub Pages at your domain registrar (section 10). `npm run check:dns` tells you when they're right; then `npm run deploy -- --https`.
6. Sign up on the site, then run `npm run setup:supabase` again and enter your handle to become a **moderator**.

Sections 5–10 below are the same steps done by hand, if you prefer.

## 2. Pages

| Route | Screen | Notes |
| --- | --- | --- |
| `/` | Home feed (Stitch) | Tabs: For you, Following, Photos, Thoughts (incl. polls), Reels, Songs. Live search. |
| `/login` | Log in (Stitch) | Password, "Remember me", Google, link to reset |
| `/signup` | Create account (Stitch) | Name, unique handle (checked live), email, password, guidelines |
| `/verify` | Check your inbox (Stitch) | 6–8 digit email code, resend with 60 s cooldown |
| `/profile` | My profile (Stitch) | Edit profile (incl. photo), share, tabs incl. Saved |
| `/settings` | Settings (Stitch) | Account, privacy and notification switches, pause account |
| `/forgot-password` | *New, same style* | Email → code + new password |
| `/notifications` | *New, same style* | Activity list + follow requests (approve/decline) |
| `/u/:handle` | *New, same style* | Anyone's profile, follow/requested/following, private lock |
| `/post/:id` | *New, same style* | One post with replies (comments) |
| `/explore` | *New, same style* | Search people and posts, suggestions, photo & reel grid |
| `/guidelines` | *New, same style* | Community guidelines |
| `/admin/dashboard` | *New, same style* | Admin dashboard (admins only): numbers, members with last login, reports |
| `/admin/login` | *New, same style* | Admin sign-in page, separate from the app's login; non-admin accounts are told to switch account |

Post types: thought, photo, reel (MP4/WebM), song (MP3 + optional cover), poll (2–4 options). Captions are optional for photos, reels and songs.
The feed is newest-first by default (Settings → Chronological feed off = ranked "For you"), with a "↑ New posts" button when others post.
Design: clean black & white (Threads-style) with light, dark and system themes (Settings → Appearance); red is used only for likes and unread counts. Icons: Lucide.
Phones get an Instagram-style bottom menu (Home, Messages, Create, Reels, Profile). The site is installable as an app (see **Install as an app (PWA)** below; Settings → Get the app), which is also the base for an APK via PWABuilder.
Every post has a **Report** flag (spam, harassment, hate, nudity, violence, copyright, private information, other).

## 3. Project structure

```
realthing/
├── .github/workflows/deploy.yml   Build + deploy to GitHub Pages
├── public/                        favicon, Open Graph image, robots.txt
├── scripts/
│   ├── setup-supabase.mjs         npm run setup:supabase
│   ├── deploy-github.mjs          npm run deploy
│   ├── check-dns.mjs              npm run check:dns
│   ├── fetch-brand-images.mjs     npm run images
│   └── postbuild.mjs              Per-route HTML (refresh-safe), 404.html, sitemap.xml
├── src/
│   ├── components/
│   │   ├── auth/                  Email/password/code fields, Google button, form alerts
│   │   ├── layout/                AuthLayout, AppLayout, header, sidebar, footer, RequireAuth
│   │   ├── posts/                 PostCard, players, poll, composer, grid, suggestions
│   │   ├── profile/               Profile header, follow button, edit modal
│   │   └── ui/                    Icon, Avatar, Toggle, Modal, status cards, error boundary
│   ├── content/                   Brand image links, community guidelines text
│   ├── context/                   Auth, toasts, composer, notification badge
│   ├── hooks/                     Page titles, pagination, cooldowns, media playback
│   ├── lib/                       Supabase client, formatting, validation, uploads, errors
│   ├── pages/                     One file per route
│   ├── services/                  All Supabase queries
│   └── types/models.ts
├── supabase/
│   ├── schema.sql                 Tables, triggers, RLS, storage, moderation (run once)
│   ├── upgrade-moderation.sql     For databases set up with an earlier version
│   ├── cron.sql                   Weekly digest schedule
│   ├── email-templates/           Code emails in the realfeed style
│   ├── functions/weekly-digest/   Edge Function (Deno) that emails via Resend
│   └── tests/                     114 database behaviour tests (local Postgres only)
├── index.html                     SEO + Open Graph tags
├── tailwind.config.js             Stitch design tokens + system font stack
└── vite.config.ts
```

## 4. Run it on your computer (Windows 11, VS Code)

Install **Node.js 20 LTS** from nodejs.org and **Git** from git-scm.com. Then in the VS Code terminal (PowerShell):

```powershell
node -v                      # should print v20.x (18.18 or newer works)
npm install                  # first time only
Copy-Item .env.example .env  # then open .env and paste your Supabase URL and anon key
npm run dev                  # opens on http://localhost:5173
```

Other commands:

```powershell
npm run typecheck   # TypeScript check only
npm run build       # production build into dist/ (type-check + build + route pages)
npm run preview     # serve the production build locally
```

If `.env` is missing, the site shows a "realfeed. isn't connected yet" screen instead of a blank page.

## 5. Supabase setup (once)

1. Create a project at supabase.com (pick a region close to your users).
2. **SQL Editor → New query** → paste all of `supabase/schema.sql` → **Run**. It should finish with "Success".
3. **Project Settings → API**: copy the **Project URL** and the **anon / publishable** key (for `.env` and GitHub secrets).
4. **Authentication → URL Configuration**
   - Site URL: `https://realfeed.sbs`
   - Redirect URLs: `https://realfeed.sbs/**` and `http://localhost:5173/**`
5. **Authentication → Sign In / Providers → Email**: keep **Confirm email** on. Set minimum password length to **8**.
6. **Authentication → Email Templates**: the app asks for codes, so replace the body of these templates with the files in `supabase/email-templates/`:
   - Confirm signup → `confirm-signup.html`
   - Magic Link → `magic-link.html`
   - Reset Password → `reset-password.html`
   - (Leave "Change Email Address" as it is: it uses a link, which the app handles.)

Dashboard menu names change from time to time; if one doesn't match, look for the closest one.

## 6. Resend (email delivery)

1. In Resend → **Domains**, add `realfeed.sbs` and create the DNS records Resend shows you at your domain registrar. Wait until it says **Verified**. (These records don't clash with the GitHub Pages records below.)
2. Resend → **API Keys** → create a key with **Sending access**.
3. Supabase → **Authentication → Emails → SMTP Settings** → enable custom SMTP:

   | Field | Value |
   | --- | --- |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | your Resend API key |
   | Sender email | e.g. `hello@realfeed.sbs` |
   | Sender name | `realfeed.` |

4. Optional: raise the email limit in **Authentication → Rate Limits**.

## 7. Google login (optional)

1. Google Cloud Console → APIs & Services → **Credentials → Create OAuth client ID** (Web application).
2. Authorized redirect URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`
3. Supabase → **Authentication → Providers → Google**: enable and paste the Client ID and Client secret.

Without this, "Continue with Google" shows a friendly error and everything else works.

## 8. Weekly digest (optional, runs on Supabase)

Needs the Supabase CLI (run through `npx`, nothing to install globally):

```powershell
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF

# make a long random secret for the scheduler (Windows PowerShell 5.1 compatible)
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
$CRON_SECRET = ($b | ForEach-Object { $_.ToString('x2') }) -join ''
$CRON_SECRET   # copy this, you need it again below

npx supabase secrets set RESEND_API_KEY=re_your_key "DIGEST_FROM=realfeed. <digest@realfeed.sbs>" CRON_SECRET=$CRON_SECRET
npx supabase functions deploy weekly-digest --no-verify-jwt
```

If the deploy step asks for Docker, newer CLI versions can deploy without it: add `--use-api`.

Then in the Supabase **SQL Editor**, run these two lines with your values (don't save them in git):

```sql
select vault.create_secret('https://YOUR-PROJECT-REF.supabase.co', 'project_url');
select vault.create_secret('PASTE-THE-CRON_SECRET', 'digest_cron_secret');
```

…and then run `supabase/cron.sql`. The digest goes out every Sunday at 09:00 UTC to people who turned **Weekly digest email** on (it's off by default; only people who opt in get it). To test it right away:

```powershell
Invoke-RestMethod -Method Post -Uri "https://YOUR-PROJECT-REF.supabase.co/functions/v1/weekly-digest" -Headers @{ "x-cron-secret" = $CRON_SECRET }
```

## 8a. Scheduled posts, reels and stories

Like Instagram's **Schedule this post**: in the post box turn on **Schedule this post / reel**, pick a date and time (10 minutes to 75 days ahead) and tap **Schedule**. In the story editor tap the **clock** next to *Share to Story*. Files upload right away; at the chosen time the database shares it by itself and the author gets an Activity notification (“your scheduled reel is now live”).

- **Scheduled content** (`/scheduled`, also on your own profile and in Settings): grouped by day with the exact time; **Share now**, **Reschedule** and **Delete** (deleting removes its files).
- Everything is checked when you schedule it (caption length, poll options, files, story limits), so it can't fail later because of the post itself. If something still can't be shared (e.g. 30 stories that day) it is marked **Couldn't be shared** with the reason.
- A pg_cron job shares due items every minute; the app also asks for it when someone opens Realfeed, so posts still go out if pg_cron is off. Stories last 24 hours from the moment they go live.
- Setup: run `supabase/upgrade-scheduled-posts.sql` once in the SQL Editor (safe to run again). Tests: `supabase/tests/scheduled-tests.sql` (32 checks).

## 8b. Admin dashboard and moderation

**/admin/dashboard** (sidebar → Dashboard) is only visible to admins. It has its own sign-in page at **/admin/login**, separate from the app's login; plain **/admin** opens the dashboard too. Sections:

- **Overview:** today (visitors, new members, logins, new posts); all-time members, posts, likes, replies, saves, follows, poll votes and file storage; content by type (photos, reels, songs, thoughts, polls); 14-day charts of visitors, members and posts; most visited pages, where visitors come from, phone vs computer; Google vs email sign-ins; most active members, recent logins, newest members and top posts.
- **Visitor counting** is anonymous: one random browser id per page per day (no names, no IP addresses, respects Do Not Track), kept for 120 days. Mention it in your privacy policy.
- **Users:** every member with email, sign-in method, join date, last login time and post count; searchable.
- **Reports:** posts reported with the flag button.

Setting it up on an existing database: run `supabase/upgrade-admin-dashboard.sql` once in the SQL Editor (it also makes the first account an admin if there is none yet).

**One person’s page (`/admin/users/<id>`)** — open it with **Manage** on the Users page, or by tapping someone's name in Posts, Reels or Comments:

- Account: name, @username, email, sign-in method, exact join time, last login, email confirmed, verified on, user ID (with copy buttons).
- Numbers: photos, reels, thoughts, songs, polls, stories, comments, likes received and given, followers, following, messages sent (a count only; chats stay private).
- Everything they posted, newest first with the exact date and time: posts and reels (with thumbnails and a type filter), comments (with the post each one is on) and stories (live or expired).
- Admin actions: edit their profile (name, username, bio, location, private, remove photo), give or remove the blue tick, edit or delete any caption or comment, delete posts, reels and stories, **block login** (they can't log in and are signed out within about an hour; unblock any time) and delete the account.
- Posts, Reels and Comments pages now show the exact date and time on every row, have **All time** next to the date range, and an **Edit** button.
- **History (/admin/history, and a History tab on each person's page):** the database itself records every deleted account (email, name, username, join date, last login and their numbers), post, reel, comment and live story (text, type, likes, poll options, dates, file names), who removed it (an admin, the person themself, someone else, together with the account or post, or the Supabase dashboard) and exactly when. Admin profile, caption and comment edits are recorded with before → after, and login blocks and unblocks too. Searchable, filterable and exportable to CSV. Nobody can delete or change the history from the app (the table has no access rules for anyone; only database functions write to it). Photo and video files are still removed from storage; chats are never recorded.
- Setup: run `supabase/upgrade-admin-manage.sql` in the SQL Editor (safe to run again; it includes the history). Tests: `supabase/tests/admin-manage-tests.sql` (51 checks).

Reports from the flag button land on the Reports tab.

- Make yourself a moderator: sign up on the site, then run `npm run setup:supabase` and enter your handle at the last step. Or in the Supabase SQL Editor:
  ```sql
  insert into public.admins (user_id) select id from public.profiles where handle = 'your_handle';
  ```
- **Keep post** closes its reports. **Remove post** deletes it for everyone, with its files.
- Moderators can see posts from private accounts (only to review them), and nobody can make themselves a moderator through the app.

## 9. Deploy to GitHub Pages

**Plan requirement:** GitHub Pages from a **private** repository needs GitHub Pro (personal accounts) or Team/Enterprise. You have Pro, so `realthing` can stay private. The published website itself is always public.

**Easy way:** after copying the code into your clone (9.1), run `npm run deploy`. It does 9.2 for you, pushes, waits for the deploy and checks your DNS.

### 9.1 Put the code in the repository (keeps any files already there)

```powershell
cd $HOME\Documents
git clone https://github.com/ritikkushwaha9455-sys/realthing.git
cd realthing
git branch --show-current          # note the branch name (main or master)

# unzip the project and copy it in WITHOUT deleting existing files
Expand-Archive -Path "$HOME\Downloads\realthing.zip" -DestinationPath "$HOME\Downloads\realthing-src" -Force
robocopy "$HOME\Downloads\realthing-src\realthing" . /E /XD node_modules dist
```

`robocopy` adds and updates files but never deletes anything that's already in your repo. If your repo already had its own `README.md` or `.gitignore`, robocopy overwrote them; merge any lines you want to keep back in before committing (`git diff` shows the changes).

The deploy workflow runs for both `main` and `master`. If the repo was empty, run `git branch -M main` before pushing.

```powershell
npm install
npm run build                       # must finish without errors before you push
git add -A
git status                          # check: no .env and no node_modules in the list
git commit -m "Add realfeed website"
git push -u origin HEAD
```

### 9.2 Repository settings on github.com

1. **Settings → Secrets and variables → Actions → New repository secret**, add:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your anon / publishable key
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. **Actions** tab → open "Deploy to GitHub Pages" → **Run workflow** (or push again). Wait for both jobs to turn green.

Every push to the branch deploys automatically after that.

## 10. Connect realfeed.sbs and turn on HTTPS

1. **Verify the domain (recommended, prevents takeovers):** your GitHub profile → **Settings → Pages → Add a domain** → `realfeed.sbs`. Add the TXT record GitHub shows at your registrar, then click **Verify**.
2. At your domain registrar's DNS settings for `realfeed.sbs`, remove any parking/forwarding records for `@` and `www`, then add:

   | Type | Name | Value |
   | --- | --- | --- |
   | A | @ | 185.199.108.153 |
   | A | @ | 185.199.109.153 |
   | A | @ | 185.199.110.153 |
   | A | @ | 185.199.111.153 |
   | AAAA | @ | 2606:50c0:8000::153 |
   | AAAA | @ | 2606:50c0:8001::153 |
   | AAAA | @ | 2606:50c0:8002::153 |
   | AAAA | @ | 2606:50c0:8003::153 |
   | CNAME | www | ritikkushwaha9455-sys.github.io |

3. Repository → **Settings → Pages → Custom domain** → `realfeed.sbs` → **Save**. (With GitHub Actions deployments no `CNAME` file is needed.)
4. When the DNS check passes, tick **Enforce HTTPS**. DNS and the certificate can take from a few minutes up to 24 hours.
5. Check from PowerShell: `Resolve-DnsName realfeed.sbs` should list the four 185.199.x.153 addresses.
6. Make sure Supabase's Site URL and Redirect URLs use `https://realfeed.sbs` (section 5).

## 11. Testing

What was checked before delivery:

- **TypeScript:** `tsc --noEmit` — 0 errors. **Production build:** passes.
- **Database:** `supabase/schema.sql` run on PostgreSQL 16 with a Supabase-like stub; **114/114** behaviour tests pass (sign-up profiles and unique handles, RLS on every table, private accounts and follow requests, polls, counters, notifications and the notification setting, paused accounts, storage folders, digest permissions, reports and moderators). The same 97 pass on an older database upgraded with `upgrade-moderation.sql` (run twice).
- **Browser (Chromium, mocked Supabase API, GitHub-Pages-like server):** all 14 routes at 1280 px, plus mobile (390 px) and tablet (820 px) views — correct titles, **no horizontal scrolling, no console errors**; refresh on `/settings`, `/login` etc. works, and `/u/…`, `/post/…` load through `404.html`.
- **Interactions:** 29/29 pass (like, save, poll vote, song/reel playback one-at-a-time, tabs, live search, composer validation, Esc to close, settings switches, private profile, mobile menu, login redirects, handle availability, code cooldown, password reset steps). Open-redirect attempts (`next=//evil.com`, `https://…`, `/\…`) all stay on the site.
- **Moderation (browser):** 11/11 — report needs a reason, sends reason + details, owners see Delete and others see Report, admin queue groups and sorts reports, Keep and Remove work.
- **Accessibility (axe-core, WCAG 2 A/AA):** 10 screens (incl. Moderation and Guidelines), 0 violations.
- **Setup scripts:** `setup:supabase` tested against a mock Supabase Management API that ran the SQL on real PostgreSQL (fresh install, re-run/upgrade, moderator, bad token, bad project ref, SQL-injection attempt in the handle). `deploy` tested with a stand-in GitHub CLI and a local git remote (secrets go through stdin, `.env` and `node_modules` are never pushed, only the new workflow run is watched, HTTPS retry mode).

Not tested here (needs your accounts): the real Supabase Management API and CLI, Resend delivery, Google login, the real GitHub CLI and Actions run, DNS/HTTPS, Safari/Firefox and real phones. If a script step fails, it prints what went wrong and the manual section of this README covers the same step.

**Launch checklist**

- [ ] Sign up with a real email → code arrives (check spam) → account works
- [ ] Log in / log out, "Remember me" off → closing the browser logs you out
- [ ] Forgot password → code → new password works
- [ ] Post one of each type: thought, photo, reel, song (MP3), poll
- [ ] Like, reply, save, vote, share from a second account → Activity badge and list update
- [ ] Make an account private → second account sees "Requested" → approve → posts appear
- [ ] Edit profile + photo; change username; change email (confirmation mail arrives)
- [ ] Pause account → it disappears for others → log in again → it's back
- [ ] Open https://realfeed.sbs/settings directly and refresh → no GitHub 404 page
- [ ] Phone check: menu button, composer, video and song playback
- [ ] Report a post from a second account → it shows on /admin → Keep / Remove work
- [ ] Optional: weekly digest test call (section 8)

## 12. Known limits and notes

- **Community guidelines** live in `src/content/guidelines.ts`. They're your platform's rules: keep them matching how you actually moderate, and update the date when you change them.
- **Music uploads:** people can upload MP3s. The guidelines only allow music they own or may share, and anyone can report a post as “Copyright”. There's no automatic copyright detection: a moderator decides on /admin.
- Account deletion isn't in the design, so it isn't built. Pausing (Settings) is.
- `/u/…` and `/post/…` pages work but are served by GitHub Pages with HTTP status 404, so search engines won't index them. The main pages return 200.
- Photo/video/song links are private and expire after 6 hours; refreshing the page renews them.
- The Activity badge refreshes when you navigate, when the tab regains focus, and every minute (not instant).
- The decorative Stitch photos load from `public/images/` once you run `npm run images` (and commit them). Until then the site uses the original Stitch links, and a pink tile if those break.
- The search box is hidden on phones, as in the Stitch design.
- Fonts use the Apple system stack you asked for (SF Pro on Apple devices, Segoe UI on Windows), so it looks slightly different from the Inter font in the Stitch preview.

## Messages (direct chat)

Private one-to-one chat at **/messages** (desktop sidebar or header → Messages; phones → Messages in the bottom bar; or **Message** on a profile).

- Inbox with search, last message, time, unread counts and muted chats; **New message** to find people.
- **Message status** under your latest message: Sending → **Sent** (the database stored it) → **Delivered** (the other person's app received it and confirmed) → **Seen** (they opened the chat while it was on screen). Failed sends show **Retry**; retries reuse the same client id, so nothing is duplicated.
- **Read receipts** can be switched off (Settings → Messages). Then your "Seen" isn't shared; your unread counts still clear. Your private read position, mute and clear times are never readable by the other person.
- **Reply** (quoted preview; tap it to jump to the original), **Copy**, **Edit** (your text messages, within 15 minutes, marked "Edited"), **Unsend** (removed for everyone, photo file deleted and access revoked; people may already have seen or copied it), **Delete for me** (hidden only for you), **Report** (goes to `message_reports` for moderators).
- Phones: long-press a message for its menu. Desktop: hover and use the ⋯ button.
- Live updates via Supabase Realtime (`messages`, `read_receipts`, `message_hidden`, your own `conversation_members` row); **Typing…** uses a realtime broadcast (nothing stored). If the live connection drops, the app checks every few seconds instead.
- Photos (JPG, PNG, WebP, GIF up to 5 MB) in a private `chat-media` bucket, shown through short-lived signed links, readable only while the message is visible to you.
- Database rules: only members read a chat, blocks and "who can message you" (Everyone / People I follow / Nobody) are enforced in SQL, 20 messages per 30 seconds.
- Set up / upgrade an existing project: run `supabase/upgrade-messages.sql` in the SQL Editor (safe to run again; it upgrades older chat installs without touching existing messages).
- Not built: online / last-active status, upload progress bars, a moderator screen for message reports (they're stored and readable by admins).

## Usernames

Edit profile → **Username** (3–30 characters: letters, numbers, `_` and `.`; no dot at the start/end, no `..`). The app checks availability while you type; the database has the final say (unique, case-insensitive, reserved and abusive names blocked, at most 5 changes a day — the same rules apply to direct API updates through a trigger). Posts, comments, follows, chats and notifications use the permanent account id, so nothing moves. Old `/u/old-name` links redirect to the new name until someone else claims the old one.

## Reels

**/reels** (phone bottom bar → Reels, or sidebar → Reels) is a full-screen vertical viewer of video posts (`posts.type = 'reel'`, MP4/WebM). One reel plays at a time (muted by default because of browser autoplay rules; tap 🔇 for sound), only the reels next to the current one are loaded, playback pauses when the tab is hidden. Swipe / mouse wheel / ↑↓ keys / the up-down buttons move between reels; tap to pause; Space pauses and `m` mutes on a computer. Like, Comment (bottom sheet on phones, side panel on computers, with replies and edits), Share (copy link, the phone's share menu, or send in Messages) and Save all use the existing tables. `/reels?id=<post id>` opens a specific reel; the viewer remembers where you were.

**Progress bar:** a thin line across the full width of the reel with equal margins, just above the bottom bar and under the username/caption. It follows real playback (painted every frame from the video, no re-renders), stops when the video is paused, starts again from zero on the next reel, pulses while the video is loading, and you can tap or drag it to jump (a small time bubble shows while dragging; ←/→ jump 5 s with the keyboard).

Uploading: the composer's video button checks length (≤ 3 minutes), size (200 px – 4K) and grabs a poster frame in the browser (`posts.poster_path`). Limits live in `REEL_LIMITS` in `src/lib/media.ts`. The browser does not transcode or compress video; for large scale, add a media service (e.g. Mux or Cloudflare Stream) for compression, thumbnails and adaptive streaming.

Set up on an existing project: run `supabase/upgrade-usernames-reels.sql` once in the SQL Editor.

## Verified accounts (blue tick)

A blue seal with a white check (`#1D9BF0`, 17 px, tooltip "Verified Account") appears next to verified names in posts, profiles, Reels, comments and replies, chats (inbox, header, new message), search results, notifications/follow requests and Settings. (Realfeed doesn't have followers lists or stories yet; the badge component is ready for them.)

- **Request:** Settings → Verification → category (Creator, Business, Public figure, Organization), reason and links. Status shows Pending / Rejected (with the admin's note; a new request is possible 7 days after a rejection) / Verified.
- **Review:** Admin Dashboard → Verification: approve or reject with a note, grant a tick by @username, remove a tick, and a decision log of every action.
- **Security:** `profiles.is_verified`, `verified_category` and `verified_at` can only change inside the admin functions — a trigger blocks every other change (including direct API updates and new sign-ups). Requests and the audit log have row-level security (people see their own requests; only admins see the queue and the log). Usernames can change; the tick stays because it's stored on the account, not the name. Nothing is ever verified automatically.
- Set up on an existing project: run `supabase/upgrade-verification.sql` once in the SQL Editor.

## Stories

Instagram-style stories that disappear after 24 hours.

- **Create:** tap **Your story** (or the + on it) at the top of Home. Pick a photo, a video (MP4/WebM up to 50 MB; up to 60 seconds are shown) or a text story on a colour background.
- **Editor:** add text (5 fonts, size, alignment, colours, background box), emoji, decorative stickers and interactive stickers — mention, poll, questions, countdown, hashtag and link (https only). Drag to move, use the round handle to resize and rotate, bring forward / send backward, delete, undo / redo (Ctrl/Cmd+Z). Photos and videos can be filled, fitted, zoomed and moved; videos can be trimmed and muted. Preview before sharing.
- **Viewer:** tap right / left for next / previous, hold to pause, swipe down to close, arrow keys and Space on desktop. Viewers can react, reply (the reply goes to Messages), vote in polls and answer questions. The owner sees **Viewers** (who watched, reactions and answers) and can delete a story. Each story has its own link: `/stories/<id>`.
- **Privacy:** private accounts' stories are only shown to accepted followers; blocked people never see each other's stories. The 24-hour limit is enforced by the database itself (row-level security and the storage rules), not just the app.
- **Not included yet:** a music sticker (needs a licensed music library), and video trimming is applied when playing — the full file is still uploaded.
- **Setup:** run `supabase/upgrade-stories.sql` in the Supabase SQL Editor once. Run it after `upgrade-messages.sql`, `upgrade-usernames-reels.sql` and `upgrade-verification.sql`. Fresh installs get everything from `schema.sql`.

## Admin dashboard (v2) and data usage

Open **/admin** (or Settings → Admin dashboard, or the dashboard icon in the phone header). Only accounts in `public.admins` get in; every number comes from server functions that check `is_admin()` themselves, so other accounts get an error even through the API.

- **Sections:** Overview, Analytics, Posts, Reels, Stories, Comments, Messages overview (counts only — chats stay private), Users, Reports, Verification, Storage & usage, Settings. Sidebar on computers, a menu drawer on phones.
- **Dates:** Today, 7, 30, 90 days or a custom range (up to 366 days). Charts are drawn from real rows; CSV export for analytics, users (no emails) and content lists.
- **Active users:** signed-in people who opened a page, posted, replied, liked, messaged or used stories. Page visits are only counted since visitor counting was switched on, and the dashboard says so.
- **Storage & usage (/admin/usage):** database size and biggest tables, files by bucket and type (photos, videos, stories, profile pictures, message attachments), uploads per day, who uses the most space, daily size history, and a button to delete expired story files. Bandwidth, realtime connections and billing quotas are not visible from the database — use **Open Supabase Usage Dashboard**. Plan limits for the warnings default to the Supabase Free plan and can be changed in Settings.
- **Setup:** run `supabase/upgrade-admin-usage-follows.sql` once (after `upgrade-messages.sql`, `upgrade-usernames-reels.sql`, `upgrade-verification.sql`, and ideally `upgrade-stories.sql`). With pg_cron turned on, a size snapshot is also saved every night.

## Followers and following lists

Tap **Followers** or **Following** on any profile: a full-screen list on phones, a panel on computers. Header: back arrow and @username, then the two tabs with real counts (underline on the current one) and a username search. Each row is just the photo (44px), **@username** with the blue tick right after it, and a Follow / Following pill (no button on your own row). Unfollowing asks first; counts update at once and stay after a refresh. Lists come from `list_follows()` (30 at a time, more as you scroll), which follows the same privacy as posts (private accounts: approved followers only) and hides blocked and paused accounts. (The old per-row **Remove follower** button was taken out to keep rows clean.)

## Story camera

**Add to your story** opens a full-screen camera (edge to edge, safe-area aware). Tap the big button for a photo, hold it to record (or switch to Video and tap start/stop). Gallery at the bottom left (shows your last photo), front/back switch at the bottom right, flash at the top right on cameras that have a torch, Text for a text story. After a photo or video you get a full-screen review with **Retake** and **Continue**; the camera is switched off while you review and whenever you leave.

- **Switching:** asks for the exact camera (`facingMode: exact`), falls back to the other camera's `deviceId` when a browser ignores `facingMode`, stops the old camera first, ignores stale results when tapped quickly, and is disabled when there is only one camera.
- **Quality:** asks for 1920×1080 at up to 30 fps (landscape numbers: phones rotate the stream themselves). Photos use the browser's full-resolution photo API where available, otherwise a full-size frame; camera JPEGs up to 1920 px are uploaded without re-compressing. Videos record at about 5 Mbps.
- **Mirroring:** only the front-camera *preview* is mirrored; saved photos and videos are not.
- The microphone is only asked for when you first record. If the camera is blocked, missing or taken away, a message explains what to do and the gallery and text stories still work.

## Video autoplay

Feed videos load when they get close to the screen and play by themselves when at least 60% visible — one at a time, the most visible one. Sound is tried first; if the browser blocks it, the video plays muted with a "Tap for sound" button, and your sound choice is remembered for the rest of the session (also in Reels). Pausing is respected, videos pause when the tab is hidden, and Data Saver turns autoplay off. Reels only show vertical videos.

## Feed videos, stories row and bottom bar (mobile)

- **Feed videos** keep their real shape (read from the poster, then the video): full width of the post on phones and never taller than the space between the header and the bottom bar (on very short screens a little is cropped top/bottom rather than showing side bars); up to 80% of the screen height and centred on bigger screens. Controls float over the video, fade while it plays and come back on tap or hover; the sound button always stays.
- **Stories row:** your circle first (blue + to add), then new stories (green ring), then ones you've seen (grey ring); 58px photos, 12px usernames with the blue tick, loading placeholders and a short hint when nobody you follow has a story.
- **Bottom bar:** full width, five equal tabs (Home, Messages, Create, Reels, your photo), 24px Lucide icons, the current tab filled/bolder, unread count on Messages, safe-area padding, light and dark colours. Page content stops above it.

## Voice & video calls

One-to-one calls from any chat (📞 voice, 🎥 video in the chat header, or **Call back** on a call line).
- **How it works:** the sound and video go directly between the two devices (WebRTC, encrypted). Supabase only passes the ring / answer / hang-up and the connection-setup notes (Realtime on `calls` and `call_signals`), and writes one line in the chat: "Video call · 2:31", "Missed voice call", "Voice call declined". Nothing from the call is recorded or stored.
- **Who can call:** the two people in an existing chat, unless one blocked the other (same rules as messages). One call at a time; a busy person can't be called; at most 6 calls a minute.
- **Ringing:** the other person's Realfeed must be open (any page, tab or installed app). Unanswered calls stop after 45 seconds and become "Missed". Closing the tab ends the call for both.
- **In the call:** mute, camera on/off, flip camera (phones with two cameras), timer, "Muted" / "Camera off" shown to the other person, "Reconnecting…" on a bad network.
- **Set up:** run `supabase/upgrade-calls.sql` (undo: `rollback-calls.sql`), then deploy. Run it again after updating the app; it's safe to re-run.
- **If a call can't start:** the call screen says why (calling not set up, microphone/camera blocked, no internet, they're busy) with **Close** and **Try again**.
- **Stuck calls:** both phones send a small "still here" ping every 20 s; a call nobody pings for 60 s (a phone died or the page was closed) is closed, so nobody stays "already in a call".
- **Networks:** free public STUN servers are used. Some strict mobile networks need a TURN relay; set `VITE_TURN_URLS`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` (a TURN provider gives these) if calls stay on "Connecting…".
- **Video shape:** a laptop's wide picture on a phone (or a phone's tall picture on a laptop) is shown whole, with dark bars, so faces are never cut off; same-shape pictures fill the screen. Your own small picture takes your camera's shape.
- **Flip camera:** the current camera is switched off before the other one opens (most phones can't run both); laptops with two webcams switch between them.
- **Not yet:** group calls, screen sharing.

## Phone notifications (calls & messages)

Calls ring and new messages show even when Realfeed is closed or the phone is locked (Web Push).
- **Ringing call:** a notification with the caller's name and photo, **Answer** and **Decline** buttons, vibration, and it stays until handled. Answer opens Realfeed and connects; Decline ends the call without opening the app. If the caller hangs up first it turns into "Missed call".
- **Messages:** one notification per chat (newest text + "3 new messages"); muted chats and blocked people never notify. Nothing shows while Realfeed is open on the screen (the app shows it itself).
- **Turn on:** Settings → *Calls & messages on this device* → **Turn on notifications** (or the "Don't miss calls" card in Messages). Per device; logging out turns it off on that device.
- **iPhone / iPad:** works only in the installed app (Home Screen), iOS 16.4 or newer.
- **Limits of a web app:** Android and iOS don't let websites take over the whole lock screen like WhatsApp; the call shows as a high-priority notification instead. A full-screen ringing call needs a native app.
- **Privacy:** only each device's push address is stored (`push_subscriptions`). The message text travels inside the notification, encrypted for that one device (RFC 8291); the push services can't read it. The service worker shows notifications and stores nothing.
- **Set up (once):** `npm run setup:push` (logs in to Supabase, makes the keys, saves them as Supabase secrets, deploys `supabase/functions/push`), then run `supabase/upgrade-push.sql` in the SQL Editor. Undo: `rollback-push.sql`.

## Android app (calls that ring like a phone call)

Websites can't take over the screen or play a ringtone when they're closed, so `android/` is a small Android app that shows realfeed.sbs inside the app and adds real call ringing:
- **Incoming call:** full-screen call screen over the lock screen (or a call banner while the phone is in use) with the phone's ringtone and vibration, **Answer** / **Decline**. Answer opens the call in the app; Decline ends it without opening. Unanswered → "Missed call". Messages show as notifications.
- **Everything else** is the website itself (login, feed, chat, calls); updates to the site show up in the app at once. Ads are not shown inside the app. "Continue with Google" opens in the browser and comes back to the app.
- **How it rings:** the `push` function sends a high-priority Firebase Cloud Messaging data message to the app's token (`push_subscriptions` with platform `android`); `PushService` shows a CallStyle notification with a full-screen intent (`IncomingCallActivity`) and the ringtone on repeat until answered, declined or 45 s pass.
- **Set up (once):** Firebase (free): create a project → add an Android app with package `sbs.realfeed.app` → download `google-services.json`; Project settings → Service accounts → Generate new private key. Then `npm run setup:android` (finds both files in Downloads, makes the signing key in `android-signing/`, saves GitHub + Supabase secrets, redeploys `push`) and `npm run deploy`. Re-run `supabase/upgrade-push.sql` once.
- **Build:** `.github/workflows/android.yml` builds the signed APK on GitHub (nothing to install on your computer) and publishes it to the `android-latest` release and **https://realfeed.sbs/download/realfeed.apk**. Install it on the phone (allow "install unknown apps" once).
- **Keep `android-signing/` safe** (back it up): every update must be signed with the same key. It's in `.gitignore`, and `npm run deploy` refuses to commit it or the Firebase files.
- **Google sign-in in the app** needs `sbs.realfeed.app://auth-callback` in Supabase → Authentication → URL Configuration → Redirect URLs.
- **iPhone:** not possible as a web app; it would need a native iOS app (Apple developer account + CallKit).

## Install as an app (PWA)

- **Manifest** (`public/manifest.webmanifest`): name/short name Realfeed, `start_url` and `scope` `/`, standalone, portrait, white theme/background, icons 192, 512 and maskable 512 (the real logo), shortcuts to Reels / Messages / Profile, and `related_applications` (webapp) so Chrome can tell the site when it's already installed.
- **Header "Install App" button** (green pill beside Search): shows for everyone not using the installed app, where installing is possible. Phones show "Install" (just the icon below 360px, or below 400px for admins); 768px and up shows "Install App". Hidden inside the installed app, when Chrome reports it installed, and in Firefox on computers (which can't install web apps).
- **Floating "Install Realfeed" banner** (near-black card above the bottom bar, bottom-right on computers): on phones from the first visit (after ~3 seconds), on computers only when the browser offers its install dialog. Not shown on Reels, Messages, Stories, login or admin pages. **×** hides it for 14 days; the header button stays.
- **What Install does:** if the browser offered its install dialog (`beforeinstallprompt`: Chrome, Edge, Samsung Internet), that real dialog opens — only after the tap. Otherwise a sheet shows the exact steps for that browser: iPhone/iPad Safari (Share → Add to Home Screen; on iOS 26 ⋯ → Share), Chrome/Edge/Firefox on iPhone (iOS 16.4+), Chrome/Samsung/Firefox/Edge/Opera on Android, Chrome/Edge/Safari on computers, and "open in Safari/Chrome first" for Instagram/Facebook in-app browsers (with Copy link).
- **Why Install used to be missing:** the manifest, icons and service worker were already valid (Chrome's own installability check reports no errors). But the only Install controls were in Settings and the desktop sidebar, and they appeared only after Chrome fired `beforeinstallprompt`. Chrome fires that only after the person has tapped the page and stayed a while, never when already installed, never on iPhone, never in Firefox/Safari or in-app browsers. The app also hid Chrome's own mini install bar (`preventDefault`) without showing anything in its place on phones.
- **Service worker** (`public/sw.js`): stores only this site's public files — app code in `/assets/` (newest 80), icons, manifest, `offline.html`. Pages are always loaded fresh. Supabase data, sign-in tokens, messages, photos, videos and anything sent with an `Authorization` header are never stored.
- **Offline:** a branded "You're offline" page that reloads by itself when the connection is back.
- **Updates:** `npm run build` stamps `sw.js` with a build id, so after each deploy open apps show **Update ready → Refresh**.
- **Speed:** screens other than Home, Log in and Profile load the first time they're opened, and the bottom-bar screens are fetched quietly a few seconds after the first screen (skipped with Data Saver).

## Cloudflare R2 media storage

New photos, videos, songs, story files, profile photos and chat photos can be stored in **Cloudflare R2** (10 GB-month free on Standard storage) instead of Supabase Storage. Supabase stays the database and login. Old files stay in Supabase and keep working.

**How it works**
- `cloudflare/media-worker/` is a small Cloudflare Worker connected straight to the R2 bucket `realfeed-media` (no R2 access keys exist anywhere). It uploads (`/upload`), makes short-lived links (`/sign`), deletes (`/delete`) and serves files with Range support for video seeking (`/f/...`).
- Every upload, link and delete is checked by Supabase with the person's own login: `public.media_access()` in `supabase/upgrade-r2-media.sql` has the same rules as the Storage policies (private accounts, story audience, chat members, admins). Files are checked by type, size and their first bytes; names are made by the Worker (`<user>/r2-<uuid>.<ext>`, chat: `<conversation>/<user>/r2-…`), so nothing can be overwritten.
- Private files (posts, stories, chat) open only through signed links (6 h / 1 h, like before). Profile photos are public.
- `media_objects` keeps the size, type and owner of each R2 file for Admin → Storage & usage → Cloudflare R2.
- Names starting with `r2-` are read from R2; everything else from Supabase. No existing row changes.

**Settings (both public, in `.env`; `npm run deploy` copies them to GitHub)**
- `VITE_MEDIA_WORKER_URL` — the Worker address, e.g. `https://realfeed-media.NAME.workers.dev`
- `VITE_MEDIA_UPLOADS=r2` — new uploads go to R2 (`supabase` = back to Supabase Storage)
- Worker secrets (Cloudflare only, set with `npm run setup` in `cloudflare/media-worker`): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `MEDIA_SIGNING_KEY`.

**Set up (once)**
1. Cloudflare dashboard → R2 → create bucket `realfeed-media` (Automatic location, Standard, public access off).
2. Supabase → SQL Editor → run `supabase/upgrade-r2-media.sql`.
3. `cd cloudflare\media-worker` → `npm install` → `npx wrangler login` → `npm run deploy` → `npm run setup` → open the Worker address (should show `"bucketConnected":true,"secretsSet":true`).
4. `npm run connect` (writes the two `.env` lines) → back in the project folder `npm run dev` to try it → `npm run deploy` to publish.

**Admin dashboard (Admin → Storage & usage → Cloudflare R2; Overview has an R2 meter too)**
- Connection check: Worker online, bucket connected, Worker secrets, Supabase SQL, uploads to R2, Cloudflare numbers.
- Meters against the free allowance: storage (10 GB), Class A (1 million/month), Class B (10 million/month), Worker requests today (100,000/day), an estimated bill, and a warning from 80%.
- Without the optional analytics token, storage and uploads are counted by Realfeed (Supabase `media_objects`); views and Worker requests need Cloudflare's numbers:
  1. Cloudflare dashboard → profile icon (top right) → **My Profile → API Tokens → Create Token → Create Custom Token**.
  2. Name `realfeed-analytics`; Permissions: **Account → Account Analytics → Read** (nothing else); Account Resources: your account → **Continue to summary → Create Token** → copy it (shown once).
  3. `cd cloudflare\media-worker` → `npm run analytics` → paste your Account ID (R2 overview page) and the token (typed hidden). It is checked with Cloudflare and saved only as Worker secrets `CF_ACCOUNT_ID` / `CF_ANALYTICS_TOKEN`. Never put it in `.env`, GitHub or chat.
- The Worker reads Cloudflare's GraphQL Analytics API (admins only, cached 5 minutes; Refresh asks again).

**Rollback**
- Uploads back to Supabase: `cd cloudflare\media-worker` → `npm run uploads:off` → project folder → `npm run deploy`. Files already in R2 keep showing.
- Remove `VITE_MEDIA_WORKER_URL` only if no R2 files are in use. `supabase/rollback-r2-media.sql` removes the SQL part.

**Costs to watch (Cloudflare dashboard → R2 → Metrics, and Billing)**: storage over 10 GB-month, Class A (uploads) over 1 million/month, Class B (views) over 10 million/month; Workers Free plan allows 100,000 requests a day. Never turn on "Infrequent Access" or the Workers paid plan without checking prices.

**Old files** are not copied yet. A separate, tested copy step (dry run first, nothing deleted) can be added once new uploads are working.

## Google AdSense

`index.html` loads the AdSense script once (`ca-pub-1235850827302516`, Auto ads) and `public/ads.txt` holds the matching line. Turn ads on/off, exclude pages and check approval and earnings in the AdSense dashboard.

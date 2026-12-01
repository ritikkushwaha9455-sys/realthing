// Sets up your Supabase project for realfeed. in one go:  npm run setup:supabase
//
// You need: your Supabase project ref, a Supabase access token, and (for emails) a Resend API key.
// Secrets you type are sent only to Supabase over HTTPS. They are never written to disk or git,
// except the public anon key, which goes into your local .env file.

import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { PROJECT } from './project.config.mjs';
import { ask, bold, confirm, dim, fail, green, info, ok, run, sqlString, step, title, warn } from './lib/cli.mjs';

const API = process.env.SUPABASE_API_URL || 'https://api.supabase.com';
const TOTAL = 7;
let token = '';
let ref = '';

class ApiError extends Error {}

async function api(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!response.ok) {
    const detail = typeof data === 'string' ? data : data?.message ?? JSON.stringify(data);
    throw new ApiError(`${method} ${path} → HTTP ${response.status}: ${detail}`);
  }
  return data;
}

const sql = (query) => api('POST', `/v1/projects/${ref}/database/query`, { query });

async function readTemplate(name) {
  return readFile(new URL(`../supabase/email-templates/${name}`, import.meta.url), 'utf8');
}

async function main() {
  title('realfeed. · Supabase setup');
  console.log(`This connects your Supabase project, creates the database, and configures login emails.
It's safe to run again: finished steps are skipped or updated.

You'll need:
  • Project ref   — Supabase → Project Settings → General (20 letters/numbers)
  • Access token  — ${bold('https://supabase.com/dashboard/account/tokens')} → Generate new token
  • Resend API key (optional now) — resend.com → API Keys`);

  // 1. Connect -------------------------------------------------------------
  step(1, TOTAL, 'Connect to your project');
  ref = await ask('Project ref', {
    env: 'RF_PROJECT_REF',
    validate: (v) => (/^[a-z0-9]{20}$/.test(v) ? null : 'That doesn’t look like a project ref (20 lowercase letters/numbers).'),
  });
  token = await ask('Access token (hidden)', {
    secret: true,
    env: 'RF_ACCESS_TOKEN',
    validate: (v) => (v.length > 20 ? null : 'Paste the full token (it starts with sbp_).'),
  });
  const project = await api('GET', `/v1/projects/${ref}`);
  ok(`Connected to “${project.name}” (${project.region ?? 'region unknown'})`);
  if (project.status && project.status !== 'ACTIVE_HEALTHY') warn(`Project status is ${project.status}. If steps fail, wait until it’s healthy.`);
  const supabaseUrl = `https://${ref}.supabase.co`;

  // 2. Database ------------------------------------------------------------
  step(2, TOTAL, 'Database tables, security rules and storage');
  const [state] = await sql(
    "select to_regclass('public.profiles') is not null as has_schema, to_regclass('public.reports') is not null as has_reports",
  );
  const schemaFile = new URL('../supabase/schema.sql', import.meta.url);
  const upgradeFile = new URL('../supabase/upgrade-moderation.sql', import.meta.url);
  if (!state?.has_schema) {
    await sql(await readFile(schemaFile, 'utf8'));
    ok('Created all tables, rules, triggers and storage buckets (schema.sql)');
  } else {
    await sql(await readFile(upgradeFile, 'utf8'));
    ok(state.has_reports ? 'Database already set up — refreshed moderation rules' : 'Upgraded existing database with reports and moderation');
  }

  // 3. Keys → .env -------------------------------------------------------------
  step(3, TOTAL, 'Public API key → .env');
  const keys = await api('GET', `/v1/projects/${ref}/api-keys`);
  const publicKey =
    keys.find((k) => k.name === 'anon')?.api_key ??
    keys.find((k) => k.type === 'publishable')?.api_key ??
    keys.find((k) => /anon|publishable/i.test(k.name ?? ''))?.api_key;
  if (!publicKey) throw new Error('Could not find the anon/publishable key. Copy it from Project Settings → API into .env yourself.');
  const envText = `# Created by npm run setup:supabase. Public values only. Never commit this file.\nVITE_SUPABASE_URL=${supabaseUrl}\nVITE_SUPABASE_ANON_KEY=${publicKey}\n`;
  if (!existsSync('.env') || (await confirm('.env already exists. Replace it?', true, 'RF_OVERWRITE_ENV'))) {
    await writeFile('.env', envText);
    ok('Wrote .env (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY)');
  } else info('Kept your existing .env');

  // 4. Auth settings ----------------------------------------------------------
  step(4, TOTAL, 'Login settings and email templates');
  await api('PATCH', `/v1/projects/${ref}/config/auth`, {
    site_url: PROJECT.siteUrl,
    uri_allow_list: `${PROJECT.siteUrl}/**,${PROJECT.localUrl}/**`,
    external_email_enabled: true,
    mailer_autoconfirm: false,
    mailer_secure_email_change_enabled: true,
    password_min_length: 8,
    mailer_subjects_confirmation: 'Your realfeed. code',
    mailer_templates_confirmation_content: await readTemplate('confirm-signup.html'),
    mailer_subjects_magic_link: 'Your realfeed. login code',
    mailer_templates_magic_link_content: await readTemplate('magic-link.html'),
    mailer_subjects_recovery: 'Reset your realfeed. password',
    mailer_templates_recovery_content: await readTemplate('reset-password.html'),
  });
  ok(`Site URL ${PROJECT.siteUrl}, redirects for the live site and localhost`);
  ok('Email confirmation on, 8-character minimum password, code email templates installed');

  // 5. Resend SMTP ---------------------------------------------------------
  step(5, TOTAL, 'Send emails through Resend');
  const resendKey = await ask('Resend API key (hidden, Enter to skip)', { secret: true, env: 'RF_RESEND_KEY' });
  let sender = '';
  if (resendKey) {
    sender = await ask('Sender email', {
      defaultValue: `hello@${PROJECT.domain}`,
      env: 'RF_SENDER',
      validate: (v) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? null : 'Enter an email address.'),
    });
    const smtp = {
      smtp_admin_email: sender,
      smtp_host: 'smtp.resend.com',
      smtp_user: 'resend',
      smtp_pass: resendKey,
      smtp_sender_name: 'realfeed.',
    };
    try {
      await api('PATCH', `/v1/projects/${ref}/config/auth`, { ...smtp, smtp_port: '465' });
    } catch (error) {
      if (!/smtp_port/i.test(error.message)) throw error;
      await api('PATCH', `/v1/projects/${ref}/config/auth`, { ...smtp, smtp_port: 465 });
    }
    ok(`Supabase now sends login emails from ${sender} via Resend`);
    warn(`Resend only delivers to everyone once ${PROJECT.domain} is verified at resend.com → Domains (add the DNS records it shows).`);
  } else {
    warn('Skipped. Supabase’s built-in email only allows a few emails per hour — fine for testing, not for launch.');
  }

  // 6. Google -------------------------------------------------------------
  step(6, TOTAL, 'Continue with Google (optional)');
  info(`Google Cloud Console → Credentials → OAuth client (Web). Redirect URI: ${supabaseUrl}/auth/v1/callback`);
  const googleId = await ask('Google Client ID (Enter to skip)', { env: 'RF_GOOGLE_ID' });
  if (googleId) {
    const googleSecret = await ask('Google Client secret (hidden)', { secret: true, env: 'RF_GOOGLE_SECRET' });
    await api('PATCH', `/v1/projects/${ref}/config/auth`, {
      external_google_enabled: true,
      external_google_client_id: googleId,
      external_google_secret: googleSecret,
    });
    ok('Google login turned on');
  } else info('Skipped. You can run this script again later to add it.');

  // 7. Weekly digest + moderator --------------------------------------------
  step(7, TOTAL, 'Weekly digest email and moderator (optional)');
  if (resendKey && (await confirm('Set up the Sunday weekly digest email?', true, 'RF_DIGEST'))) {
    await setUpDigest(resendKey, sender, supabaseUrl);
  } else info('Weekly digest skipped.');

  const handle = (
    await ask('Your realfeed handle to become a moderator (only after you’ve signed up; Enter to skip)', { env: 'RF_ADMIN_HANDLE' })
  )
    .replace(/^@/, '')
    .toLowerCase();
  if (handle) {
    if (!/^[a-z0-9_]{3,20}$/.test(handle)) warn('That isn’t a valid handle; skipped.');
    else {
      const rows = await sql(
        `insert into public.admins (user_id) select id from public.profiles where handle = ${sqlString(handle)} on conflict do nothing returning user_id`,
      );
      const [exists] = await sql(`select exists (select 1 from public.profiles where handle = ${sqlString(handle)}) as found`);
      if (!exists?.found) warn(`No account @${handle} yet. Sign up on the site first, then run this script again.`);
      else ok(rows.length ? `@${handle} is now a moderator (see /admin)` : `@${handle} was already a moderator`);
    }
  }

  title('Done');
  console.log(`${green('Supabase is ready.')} Next:
  1. ${bold('npm run dev')}      → try it locally at ${PROJECT.localUrl}
  2. ${bold('npm run deploy')}   → publish to ${PROJECT.siteUrl} via GitHub Pages
${dim('Run this script again any time to change emails, Google login or the moderator.')}`);
}

async function setUpDigest(resendKey, sender, supabaseUrl) {
  const cronSecret = randomBytes(32).toString('hex');
  await api('POST', `/v1/projects/${ref}/secrets`, [
    { name: 'RESEND_API_KEY', value: resendKey },
    { name: 'DIGEST_FROM', value: `realfeed. <${sender}>` },
    { name: 'CRON_SECRET', value: cronSecret },
  ]);
  ok('Stored the function secrets in Supabase');

  info('Deploying the weekly-digest function with the Supabase CLI (first run downloads it)…');
  const base = ['--yes', 'supabase@2', 'functions', 'deploy', 'weekly-digest', '--project-ref', ref, '--no-verify-jwt'];
  const env = { SUPABASE_ACCESS_TOKEN: token };
  let deployed = run('npx', [...base, '--use-api'], { env, inherit: true });
  if (!deployed.ok) deployed = run('npx', base, { env, inherit: true });
  if (!deployed.ok) {
    warn('The function didn’t deploy (the CLI may need Docker Desktop). See README → Weekly digest to finish by hand.');
    return;
  }
  ok('Deployed the weekly-digest Edge Function');

  await sql(`
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    do $do$
    declare existing uuid;
    begin
      select id into existing from vault.secrets where name = 'project_url';
      if existing is null then perform vault.create_secret(${sqlString(supabaseUrl)}, 'project_url');
      else perform vault.update_secret(existing, ${sqlString(supabaseUrl)}); end if;
      select id into existing from vault.secrets where name = 'digest_cron_secret';
      if existing is null then perform vault.create_secret(${sqlString(cronSecret)}, 'digest_cron_secret');
      else perform vault.update_secret(existing, ${sqlString(cronSecret)}); end if;
    end
    $do$;`);
  await sql(await readFile(new URL('../supabase/cron.sql', import.meta.url), 'utf8'));
  ok('Scheduled every Sunday 09:00 UTC (only people who switch it on in Settings get it)');
}

main().catch((error) => {
  console.log('');
  fail(error instanceof ApiError || error instanceof Error ? error.message : String(error));
  if (/HTTP 401/.test(String(error.message))) console.log('    The access token was rejected. Create a new one and try again.');
  if (/HTTP 404/.test(String(error.message))) console.log('    Check the project ref (Project Settings → General).');
  console.log(`    ${dim('Nothing is half-broken: fix the problem and run the script again.')}`);
  process.exitCode = 1;
});

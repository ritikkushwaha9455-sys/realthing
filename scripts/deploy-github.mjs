// Publishes realfeed. to GitHub Pages at your custom domain:  npm run deploy
//
// Needs Git and the GitHub CLI (`winget install --id GitHub.cli`), and must be run inside your
// clone of the repository. Your Supabase URL and public key are read from .env and stored as
// GitHub Actions secrets (sent through stdin, never on the command line).

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { checkDns } from './check-dns.mjs';
import { PROJECT } from './project.config.mjs';
import { ask, bold, confirm, dim, fail, green, info, ok, run, step, title, warn } from './lib/cli.mjs';

const REPO = `${PROJECT.githubOwner}/${PROJECT.githubRepo}`;
const TOTAL = 6;

function need(result, message) {
  if (!result.ok) throw new Error(`${message}\n    ${dim(result.stderr || result.stdout || `exit code ${result.status}`)}`);
  return result;
}

async function readEnv() {
  const values = {};
  if (existsSync('.env')) {
    for (const line of (await readFile('.env', 'utf8')).split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match) values[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
  return values;
}

async function main() {
  const httpsOnly = process.argv.includes('--https');
  title(`realfeed. · Deploy to ${PROJECT.siteUrl}`);

  // 1. Tools --------------------------------------------------------------------
  step(1, TOTAL, 'Check Git and the GitHub CLI');
  const gh = run('gh', ['--version']);
  if (gh.missing) {
    fail('GitHub CLI not found. Install it, then open a NEW terminal and run npm run deploy again:');
    console.log(`    ${bold('winget install --id GitHub.cli')}`);
    process.exitCode = 1;
    return;
  }
  ok(gh.stdout.split('\n')[0]);
  if (!run('gh', ['auth', 'status']).ok) {
    info('Log in to GitHub (a browser window will open)…');
    need(run('gh', ['auth', 'login', '--web', '--git-protocol', 'https'], { inherit: true }), 'GitHub login failed.');
  }
  ok('Logged in to GitHub');
  if (httpsOnly) return enableHttps();

  need(run('git', ['rev-parse', '--is-inside-work-tree']), 'Run this inside your clone of the realthing repository.');
  const origin = run('git', ['remote', 'get-url', 'origin']).stdout;
  if (!origin.toLowerCase().includes(REPO.toLowerCase())) {
    warn(`This folder’s remote is “${origin || 'none'}”, not ${REPO}.`);
    if (!(await confirm('Continue anyway?', false, 'RF_IGNORE_REMOTE'))) return;
  } else ok(`Repository ${REPO}`);

  // 2. Build -------------------------------------------------------------------
  step(2, TOTAL, 'Build the site (checks for errors first)');
  need(run('npm', ['run', 'build'], { inherit: true }), 'The build failed. Fix the error above, then run npm run deploy again.');
  ok('Build passed');

  // 3. Secrets ------------------------------------------------------------------
  step(3, TOTAL, 'Store the Supabase settings as GitHub secrets');
  const env = await readEnv();
  const url =
    env.VITE_SUPABASE_URL ||
    (await ask('Supabase URL', { validate: (v) => (/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(v) ? null : 'Like https://abcd….supabase.co') }));
  const key = env.VITE_SUPABASE_ANON_KEY || (await ask('Supabase anon / publishable key', { secret: true }));
  for (const [name, value] of [
    ['VITE_SUPABASE_URL', url],
    ['VITE_SUPABASE_ANON_KEY', key],
  ]) {
    need(run('gh', ['secret', 'set', name, '--repo', REPO], { input: value }), `Couldn’t save the ${name} secret.`);
    ok(`Secret ${name} saved`);
  }
  // Cloudflare R2 media settings (optional). Taken from .env every deploy, so .env is the one place to change them.
  for (const name of ['VITE_MEDIA_WORKER_URL', 'VITE_MEDIA_UPLOADS']) {
    const value = (env[name] ?? '').trim();
    if (value) {
      need(run('gh', ['secret', 'set', name, '--repo', REPO], { input: value }), `Couldn’t save the ${name} secret.`);
      ok(`${name} = ${value}`);
    } else if (run('gh', ['secret', 'delete', name, '--repo', REPO]).ok) {
      info(`${name} removed (not in .env)`);
    }
  }
  if ((env.VITE_MEDIA_UPLOADS ?? '').trim().toLowerCase() === 'r2' && !(env.VITE_MEDIA_WORKER_URL ?? '').trim()) {
    warn('VITE_MEDIA_UPLOADS=r2 needs VITE_MEDIA_WORKER_URL too — uploads stay on Supabase until both are set.');
  }

  // 4. Pages --------------------------------------------------------------------
  step(4, TOTAL, 'Turn on GitHub Pages with your domain');
  const pages = run('gh', ['api', `repos/${REPO}/pages`]);
  if (pages.ok) {
    need(run('gh', ['api', '-X', 'PUT', `repos/${REPO}/pages`, '-f', 'build_type=workflow']), 'Couldn’t switch Pages to GitHub Actions.');
  } else {
    const created = run('gh', ['api', '-X', 'POST', `repos/${REPO}/pages`, '-f', 'build_type=workflow']);
    if (!created.ok && /plan|upgrade|not available/i.test(created.stdout + created.stderr)) {
      throw new Error('GitHub Pages isn’t available for this private repo on your plan. It needs GitHub Pro (or make the repo public).');
    }
    need(created, 'Couldn’t turn on GitHub Pages.');
  }
  ok('Pages builds from GitHub Actions');
  const domain = run('gh', ['api', '-X', 'PUT', `repos/${REPO}/pages`, '-f', `cname=${PROJECT.domain}`]);
  if (domain.ok) ok(`Custom domain set to ${PROJECT.domain}`);
  else warn(`Couldn’t set the custom domain yet (${(domain.stderr || domain.stdout).split('\n')[0]}). Set it in Settings → Pages.`);

  // 5. Push + deploy ------------------------------------------------------------
  step(5, TOTAL, 'Push the code and deploy');
  const tracked = run('git', ['ls-files', '--', '.env']).stdout;
  if (tracked) throw new Error('.env is tracked by git! Run: git rm --cached .env   (then commit) — it must never be pushed.');
  run('git', ['add', '-A']);
  const staged = run('git', ['diff', '--cached', '--name-only']).stdout;
  if (staged.split('\n').some((file) => /(^|\/)\.env$/.test(file) || file.startsWith('node_modules/'))) {
    throw new Error('Refusing to commit .env or node_modules. Check your .gitignore.');
  }
  // The Android app's signing key and Firebase files are secrets: they live in GitHub / Supabase secrets only.
  if (staged.split('\n').some((file) => /^android-signing\/|\.(p12|jks|keystore)$|google-services[^/]*\.json$|firebase-adminsdk/i.test(file))) {
    throw new Error('Refusing to commit the Android signing key or Firebase files. Check your .gitignore.');
  }
  const branch = run('git', ['branch', '--show-current']).stdout || 'main';
  const startedAt = Date.now() - 60_000; // ignore older runs (allow for clock differences)
  if (staged) {
    need(run('git', ['commit', '-m', 'Deploy realfeed.']), 'git commit failed.');
    ok(`Committed ${staged.split('\n').length} changed file(s)`);
  } else info('No new changes to commit');
  need(run('git', ['push', '-u', 'origin', 'HEAD'], { inherit: true }), 'git push failed.');
  ok(`Pushed ${branch}`);
  if (!staged) need(run('gh', ['workflow', 'run', 'deploy.yml', '--repo', REPO, '--ref', branch]), 'Couldn’t start the deploy workflow.');

  info('Waiting for the deploy to start…');
  let runId = null;
  for (let attempt = 0; attempt < 12 && !runId; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const list = run('gh', ['run', 'list', '--repo', REPO, '--workflow', 'deploy.yml', '--branch', branch, '--limit', '5', '--json', 'databaseId,createdAt']);
    if (list.ok) {
      const fresh = JSON.parse(list.stdout || '[]').find((item) => Date.parse(item.createdAt) >= startedAt);
      runId = fresh?.databaseId ?? null;
    }
  }
  if (!runId) throw new Error(`The deploy didn’t start. Open https://github.com/${REPO}/actions to see why.`);
  need(run('gh', ['run', 'watch', String(runId), '--repo', REPO, '--exit-status'], { inherit: true }), `The deploy failed. Details: https://github.com/${REPO}/actions/runs/${runId}`);
  ok('Deployed');

  // 6. Domain + HTTPS -----------------------------------------------------------
  step(6, TOTAL, `Connect ${PROJECT.domain}`);
  if (await checkDns()) await enableHttps();
  else console.log(`\nAfter you add the DNS records, run ${bold('npm run check:dns')}, then ${bold('npm run deploy -- --https')} to switch on HTTPS.`);

  title('Done');
  console.log(`${green('realfeed. is deployed.')} Every push to ${branch} now redeploys automatically.
  Site:    ${PROJECT.siteUrl}
  Actions: https://github.com/${REPO}/actions`);
}

async function enableHttps() {
  const result = run('gh', ['api', '-X', 'PUT', `repos/${REPO}/pages`, '-F', 'https_enforced=true']);
  if (result.ok) ok(`HTTPS enforced: ${PROJECT.siteUrl}`);
  else
    warn(
      'GitHub hasn’t issued the HTTPS certificate yet (this can take up to a day after DNS is correct). ' +
        `Run ${bold('npm run deploy -- --https')} again later.`,
    );
}

main().catch((error) => {
  console.log('');
  fail(error.message);
  process.exitCode = 1;
});

// npm run setup:push
// Sets up phone notifications (calls + messages) on your Supabase project, in one go:
//   1. logs the Supabase CLI in (opens the browser the first time)
//   2. makes the notification keys (VAPID) and saves them as Supabase secrets (only the first time)
//   3. deploys the `push` Edge Function
//   4. checks that it answers
// Secret values are never printed, written to the project or committed.
// Afterwards run supabase/upgrade-push.sql once in the Supabase SQL Editor.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webcrypto } from 'node:crypto';

const isWin = process.platform === 'win32';
const green = (text) => console.log(`\x1b[32m${text}\x1b[0m`);
const yellow = (text) => console.log(`\x1b[33m${text}\x1b[0m`);
const red = (text) => console.log(`\x1b[31m${text}\x1b[0m`);
const fail = (text) => {
  red(text);
  process.exit(1);
};

function readEnv() {
  if (!existsSync('.env')) fail('No .env file here. Run this inside the realthing project folder.');
  const env = {};
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
  return env;
}

function supabase(args, { capture = false } = {}) {
  const result = spawnSync('npx', ['--yes', 'supabase', ...args], {
    stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
    shell: isWin,
  });
  return { ok: result.status === 0, out: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');

async function makeKeys() {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await webcrypto.subtle.exportKey('jwk', pair.privateKey);
  const raw = new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey));
  return { publicKey: b64url(raw), privateKey: jwk.d };
}

const env = readEnv();
const url = env.VITE_SUPABASE_URL ?? '';
const ref = (url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/) ?? [])[1];
if (!ref) fail('VITE_SUPABASE_URL in .env is missing or not a supabase.co address.');
if (!existsSync('supabase/functions/push/index.ts')) fail('supabase/functions/push is missing. Copy the update ZIP first.');
console.log(`Supabase project: ${ref}`);

// 1. Logged in?
console.log('\n[1/4] Checking the Supabase login...');
if (!supabase(['projects', 'list'], { capture: true }).ok) {
  yellow('Logging in to Supabase: a browser page opens. Approve it (if it shows a code, type that code here).');
  if (!supabase(['login']).ok) fail('Supabase login failed. Run npm run setup:push again.');
}
const projects = supabase(['projects', 'list'], { capture: true });
if (!projects.ok) fail('Still not logged in to Supabase. Run npm run setup:push again.');
if (!projects.out.includes(ref)) fail(`This Supabase login can't see project ${ref}. Log in with the account that owns it (npx supabase logout, then run this again).`);
green('Logged in.');

// 2. Keys (made once; making new ones would switch off notifications on every phone until reopened).
console.log('\n[2/4] Notification keys...');
const secrets = supabase(['secrets', 'list', '--project-ref', ref], { capture: true });
if (!secrets.ok) fail('Could not read the project secrets. Check your internet and run this again.');
if (/VAPID_PRIVATE_KEY/.test(secrets.out) && /VAPID_PUBLIC_KEY/.test(secrets.out)) {
  green('Keys already saved in Supabase (kept as they are).');
} else {
  const keys = await makeKeys();
  const dir = mkdtempSync(join(tmpdir(), 'realfeed-push-'));
  const file = join(dir, 'push.env');
  try {
    writeFileSync(file, `VAPID_PUBLIC_KEY=${keys.publicKey}\nVAPID_PRIVATE_KEY=${keys.privateKey}\nVAPID_SUBJECT=https://realfeed.sbs\n`, { mode: 0o600 });
    if (!supabase(['secrets', 'set', '--env-file', file, '--project-ref', ref]).ok) fail('Could not save the keys in Supabase. Run this again.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  green('New keys made and saved as Supabase secrets (not shown, not stored here).');
}

// 3. Deploy the function.
console.log('\n[3/4] Deploying the push function...');
let deployed = supabase(['functions', 'deploy', 'push', '--project-ref', ref, '--no-verify-jwt', '--use-api']).ok;
if (!deployed) {
  yellow('Trying the other deploy method...');
  deployed = supabase(['functions', 'deploy', 'push', '--project-ref', ref, '--no-verify-jwt']).ok;
}
if (!deployed) fail('Deploy failed. Send a screenshot of the red lines above.');
green('Function deployed.');

// 4. Check it.
console.log('\n[4/4] Checking...');
let ok = false;
for (let attempt = 0; attempt < 6 && !ok; attempt++) {
  try {
    const response = await fetch(`https://${ref}.supabase.co/functions/v1/push`, { headers: { apikey: env.VITE_SUPABASE_ANON_KEY ?? '' } });
    const body = response.ok ? await response.json() : null;
    ok = Boolean(body?.publicKey);
  } catch {
    ok = false;
  }
  if (!ok) await new Promise((resolve) => setTimeout(resolve, 3000));
}
if (!ok) fail('The function is deployed but did not answer yet. Wait a minute and open Settings in Realfeed.');
green('\nPhone notifications are ready on the server.');
yellow('Last step: run supabase/upgrade-push.sql in the Supabase SQL Editor (once).');

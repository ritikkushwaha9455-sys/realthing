// npm run setup:android
// One-time setup for the Realfeed Android app (calls that ring full screen like a phone call):
//   1. finds the two files you downloaded from Firebase (google-services.json + the service-account key)
//   2. makes the app's signing key (kept in the android-signing folder; back it up!)
//   3. saves what the GitHub build needs as GitHub secrets
//   4. saves the Firebase key as a Supabase secret and redeploys the push function
// Then `npm run deploy` builds the app on GitHub and puts it on https://realfeed.sbs/download/realfeed.apk
// Nothing secret is printed, committed or put in the website.
import { createSign, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROJECT } from './project.config.mjs';
import { bold, fail, info, ok, run, step, title, warn } from './lib/cli.mjs';

const REPO = `${PROJECT.githubOwner}/${PROJECT.githubRepo}`;
const PACKAGE = 'sbs.realfeed.app';
const SIGNING_DIR = 'android-signing';
const KEYSTORE = join(SIGNING_DIR, 'realfeed-release.p12');
const PASSWORD_FILE = join(SIGNING_DIR, 'keystore-password.txt');
const TOTAL = 5;

function stop(message) {
  console.log('');
  fail(message);
  process.exit(1);
}

function readEnv() {
  const values = {};
  if (!existsSync('.env')) return values;
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return values;
}

/** Newest file in the usual download places whose name matches. */
function findDownload(test) {
  const places = [process.env.RF_DOWNLOADS, join(homedir(), 'Downloads'), 'D:\\Downloads', join(homedir(), 'Desktop'), process.cwd()].filter(Boolean);
  let best = null;
  for (const dir of places) {
    let names = [];
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!test(name.toLowerCase())) continue;
      const path = join(dir, name);
      try {
        const time = statSync(path).mtimeMs;
        if (!best || time > best.time) best = { path, time };
      } catch {
        /* ignore */
      }
    }
  }
  return best?.path ?? null;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// google-services.json without clicking around in Firebase: register the Android app
// (sbs.realfeed.app) and download its config with the Firebase Management API.
// ---------------------------------------------------------------------------------------------
async function googleToken(account) {
  const now = Math.floor(Date.now() / 1000);
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key).toString('base64url');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${unsigned}.${signature}`,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.access_token) throw new Error(`Google login with the Firebase key failed (${response.status})`);
  return body.access_token;
}

async function firebaseApi(token, path, init = {}) {
  const response = await fetch(`https://firebase.googleapis.com/v1beta1/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Firebase said ${response.status}: ${body?.error?.message ?? 'error'}`);
  return body;
}

async function androidConfigWithKey(account) {
  const token = await googleToken(account);
  const project = account.project_id;
  const list = await firebaseApi(token, `projects/${project}/androidApps?pageSize=100`);
  let appId = (list.apps ?? []).find((app) => app.packageName === PACKAGE)?.appId;
  if (!appId) {
    info(`Adding the Android app ${PACKAGE} to Firebase...`);
    let operation = await firebaseApi(token, `projects/${project}/androidApps`, { method: 'POST', body: JSON.stringify({ packageName: PACKAGE, displayName: 'Realfeed' }) });
    for (let i = 0; i < 30 && !operation.done; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      operation = await firebaseApi(token, operation.name);
    }
    if (operation.error) throw new Error(operation.error.message ?? 'Firebase could not add the app');
    appId = operation.response?.appId;
    if (!appId) throw new Error('Firebase is still adding the app');
  }
  const config = await firebaseApi(token, `projects/-/androidApps/${appId}/config`);
  return Buffer.from(config.configFileContents ?? '', 'base64');
}

/** Second way: the Firebase CLI with your own Google login (opens the browser once). */
function androidConfigWithLogin(project) {
  info('Logging in to Firebase with your Google account (a browser page may open; approve it)...');
  run('npx', ['--yes', 'firebase-tools', 'login'], { inherit: true });
  const parse = (result) => {
    try {
      return JSON.parse(result.stdout.slice(result.stdout.indexOf('{'))).result;
    } catch {
      return null;
    }
  };
  const apps = parse(run('npx', ['--yes', 'firebase-tools', 'apps:list', 'ANDROID', '--project', project, '--json']));
  let appId = (Array.isArray(apps) ? apps : []).find((app) => app.packageName === PACKAGE)?.appId;
  if (!appId) {
    const created = parse(run('npx', ['--yes', 'firebase-tools', 'apps:create', 'ANDROID', 'Realfeed', '--package-name', PACKAGE, '--project', project, '--json']));
    appId = created?.appId;
  }
  if (!appId) return null;
  const dir = mkdtempSync(join(tmpdir(), 'realfeed-gs-'));
  try {
    const out = join(dir, 'google-services.json');
    run('npx', ['--yes', 'firebase-tools', 'apps:sdkconfig', 'ANDROID', appId, '--project', project, '--out', out]);
    return existsSync(out) ? readFileSync(out) : null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const servicesOk = (buffer) => {
  try {
    const json = JSON.parse(buffer.toString('utf8'));
    return (json.client ?? []).some((client) => client?.client_info?.android_client_info?.package_name === PACKAGE) ? json : null;
  } catch {
    return null;
  }
};

async function makeKeystore() {
  const forge = (await import('node-forge')).default;
  info('Making the app signing key (takes a few seconds)...');
  const keys = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = `01${randomBytes(8).toString('hex')}`;
  cert.validity.notBefore = new Date(Date.now() - 24 * 3600 * 1000);
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notAfter.getFullYear() + 30);
  const who = [
    { name: 'commonName', value: 'Realfeed' },
    { name: 'organizationName', value: 'Realfeed' },
    { name: 'countryName', value: 'IN' },
  ];
  cert.setSubject(who);
  cert.setIssuer(who);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const password = randomBytes(18).toString('base64url');
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { algorithm: '3des', friendlyName: 'realfeed', generateLocalKeyId: true });
  mkdirSync(SIGNING_DIR, { recursive: true });
  writeFileSync(KEYSTORE, Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary'));
  writeFileSync(PASSWORD_FILE, `${password}\n`);
  writeFileSync(
    join(SIGNING_DIR, 'README.txt'),
    'Realfeed Android app signing key.\r\n\r\nKEEP THIS FOLDER SAFE and make a backup copy (Google Drive, pen drive).\r\n' +
      'Every app update must be signed with this same key, or phones refuse to install it over the old app.\r\n' +
      'Never upload it anywhere public. It is in .gitignore, so npm run deploy never pushes it.\r\n',
  );
}

async function main() {
  title('Realfeed Android app · one-time setup');
  const env = readEnv();
  const ref = ((env.VITE_SUPABASE_URL ?? '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/) ?? [])[1];
  if (!ref) stop('VITE_SUPABASE_URL in .env is missing. Run this inside the realthing project folder.');
  if (!existsSync('android/app/build.gradle')) stop('The android folder is missing. Copy the update ZIP first.');

  // 1. Firebase files ---------------------------------------------------------------
  step(1, TOTAL, 'Firebase files');
  const accountPath = findDownload((name) => name.includes('firebase-adminsdk') && name.endsWith('.json'));
  if (!accountPath) stop('The Firebase key was not found in Downloads. Firebase → ⚙ Project settings → Service accounts → Generate new private key.');
  const account = readJson(accountPath);
  if (account?.type !== 'service_account' || !account.private_key || !account.client_email) stop(`${accountPath} is not a Firebase service-account key.`);
  ok(`Firebase key (project ${account.project_id})`);

  // google-services.json: downloaded, saved earlier, or fetched from Firebase automatically.
  const savedServices = join(SIGNING_DIR, 'google-services.json');
  let servicesText = null;
  for (const path of [findDownload((name) => name.startsWith('google-services') && name.endsWith('.json')), savedServices]) {
    if (!path || !existsSync(path)) continue;
    const text = readFileSync(path);
    if (servicesOk(text)?.project_info?.project_id === account.project_id) {
      servicesText = text;
      break;
    }
  }
  if (!servicesText) {
    info('google-services.json not downloaded: getting it from Firebase automatically...');
    try {
      servicesText = await androidConfigWithKey(account);
    } catch (error) {
      warn(`${error.message}. Trying with your Google login instead.`);
      servicesText = androidConfigWithLogin(account.project_id);
    }
  }
  const services = servicesText && servicesOk(servicesText);
  if (!services) {
    stop(`Couldn't get google-services.json. In Firebase: Project settings → Your apps → Add app → Android → package name ${PACKAGE} → Register app → Download google-services.json, then run this again.`);
  }
  if (services.project_info?.project_id !== account.project_id) stop('The two Firebase files are from different Firebase projects. Download both from the same project.');
  mkdirSync(SIGNING_DIR, { recursive: true });
  writeFileSync(savedServices, servicesText);
  ok(`google-services.json for ${PACKAGE} (kept in ${SIGNING_DIR}/)`);

  // 2. Signing key -------------------------------------------------------------------
  step(2, TOTAL, 'App signing key');
  if (existsSync(KEYSTORE) && existsSync(PASSWORD_FILE)) ok(`Using the existing key in ${SIGNING_DIR}/`);
  else {
    await makeKeystore();
    ok(`Made ${KEYSTORE}`);
    warn(`Back up the ${bold(SIGNING_DIR)} folder now (copy it to Google Drive or a pen drive). Updates need it.`);
  }
  const password = readFileSync(PASSWORD_FILE, 'utf8').trim();

  // 3. GitHub secrets ----------------------------------------------------------------
  step(3, TOTAL, 'Save the build secrets on GitHub');
  if (run('gh', ['--version']).missing) stop('GitHub CLI not found. Install it: winget install --id GitHub.cli (then open a new terminal).');
  if (!run('gh', ['auth', 'status']).ok) {
    info('Log in to GitHub (a browser window opens)...');
    if (!run('gh', ['auth', 'login', '--web', '--git-protocol', 'https'], { inherit: true }).ok) stop('GitHub login failed.');
  }
  for (const [name, value] of [
    ['ANDROID_KEYSTORE_B64', readFileSync(KEYSTORE).toString('base64')],
    ['ANDROID_KEYSTORE_PASSWORD', password],
    ['GOOGLE_SERVICES_JSON_B64', Buffer.from(servicesText).toString('base64')],
  ]) {
    const saved = run('gh', ['secret', 'set', name, '--repo', REPO], { input: value });
    if (!saved.ok) stop(`Couldn't save the ${name} secret on GitHub: ${(saved.stderr || saved.stdout).split('\n')[0]}`);
    ok(`GitHub secret ${name}`);
  }

  // 4. Supabase secret ---------------------------------------------------------------
  step(4, TOTAL, 'Save the Firebase key in Supabase (choose Yes if it asks)');
  const dir = mkdtempSync(join(tmpdir(), 'realfeed-fcm-'));
  const file = join(dir, 'fcm.env');
  try {
    writeFileSync(file, `FCM_SERVICE_ACCOUNT_B64=${Buffer.from(JSON.stringify(account)).toString('base64')}\n`, { mode: 0o600 });
    if (!run('npx', ['--yes', 'supabase', 'secrets', 'set', '--env-file', file, '--project-ref', ref], { inherit: true }).ok) {
      stop('Could not save the Firebase key in Supabase. If it asked to log in, run npm run setup:android again.');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  ok('Supabase secret FCM_SERVICE_ACCOUNT_B64');

  // 5. Push function -----------------------------------------------------------------
  step(5, TOTAL, 'Update the push function');
  let deployed = run('npx', ['--yes', 'supabase', 'functions', 'deploy', 'push', '--project-ref', ref, '--no-verify-jwt', '--use-api'], { inherit: true }).ok;
  if (!deployed) deployed = run('npx', ['--yes', 'supabase', 'functions', 'deploy', 'push', '--project-ref', ref, '--no-verify-jwt'], { inherit: true }).ok;
  if (!deployed) stop('Deploying the push function failed. Send a screenshot of the red lines above.');
  let ready = false;
  for (let attempt = 0; attempt < 6 && !ready; attempt++) {
    try {
      const response = await fetch(`https://${ref}.supabase.co/functions/v1/push`, { headers: { apikey: env.VITE_SUPABASE_ANON_KEY ?? '' } });
      ready = response.ok && (await response.json()).android === true;
    } catch {
      ready = false;
    }
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  if (!ready) warn('The function is deployed but did not confirm the Android setup yet. Wait a minute; it usually fixes itself.');
  else ok('Push function can ring the Android app');

  title('Android app setup done');
  console.log(`  Next: ${bold('npm run deploy')} builds the app on GitHub (5-10 minutes).`);
  console.log(`  Then on your Android phone open ${bold(`${PROJECT.siteUrl}/download/realfeed.apk`)} and install it.`);
  console.log(`  The two Firebase files in Downloads can now be deleted (they are saved where they are needed).`);
}

main().catch((error) => stop(error?.message ?? String(error)));

// Tiny helpers for the setup/deploy scripts (no dependencies).
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';

const paint = (code) => (text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);
export const bold = paint('1');
export const dim = paint('2');
export const green = paint('32');
export const yellow = paint('33');
export const red = paint('31');

export const title = (text) => console.log(`\n${bold(text)}\n${dim('─'.repeat(Math.min(text.length, 60)))}`);
export const step = (n, total, text) => console.log(`\n${bold(`[${n}/${total}] ${text}`)}`);
export const ok = (text) => console.log(`  ${green('✓')} ${text}`);
export const info = (text) => console.log(`  ${dim('•')} ${text}`);
export const warn = (text) => console.log(`  ${yellow('!')} ${text}`);
export const fail = (text) => console.log(`  ${red('✗')} ${text}`);

let lines = null; // answers piped in (non-interactive use and tests)

function readLine(prompt, { hidden = false } = {}) {
  if (!process.stdin.isTTY) {
    return new Promise((resolve) => {
      process.stdout.write(prompt);
      const next = () => {
        if (lines && lines.length) {
          const value = lines.shift();
          process.stdout.write(hidden ? '********\n' : `${value}\n`);
          resolve(value);
        } else if (lines && lines.done) {
          process.stdout.write('\n');
          resolve('');
        } else setTimeout(next, 20);
      };
      if (!lines) {
        lines = [];
        const rl = createInterface({ input: process.stdin });
        rl.on('line', (line) => lines.push(line));
        rl.on('close', () => (lines.done = true));
      }
      next();
    });
  }
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      process.stdout.write(prompt);
      rl._writeToOutput = () => {}; // don't echo secrets
      rl.question('', (answer) => {
        rl.close();
        process.stdout.write('\n');
        resolve(answer);
      });
    } else {
      rl.question(prompt, (answer) => {
        rl.close();
        resolve(answer);
      });
    }
  });
}

/** Ask a question. `env` lets you pre-fill the answer with an environment variable. */
export async function ask(question, { secret = false, defaultValue = '', env, validate } = {}) {
  if (env && process.env[env]) return process.env[env].trim();
  for (;;) {
    const hint = defaultValue ? dim(` (${defaultValue})`) : '';
    const answer = ((await readLine(`  ${question}${hint}: `, { hidden: secret })) || defaultValue).trim();
    const problem = validate?.(answer);
    if (!problem) return answer;
    warn(problem);
    if (!process.stdin.isTTY && lines?.done && !lines.length) throw new Error(`No valid answer for "${question}"`);
  }
}

export async function confirm(question, defaultYes = true, env) {
  if (env && process.env[env]) return /^(y|yes|true|1)$/i.test(process.env[env]);
  const answer = (await readLine(`  ${question} ${dim(defaultYes ? '[Y/n]' : '[y/N]')}: `)).trim();
  return answer ? /^y/i.test(answer) : defaultYes;
}

/**
 * Run a command. npm/npx are .cmd files on Windows and need a shell; nothing user-typed is ever
 * passed through the shell (secrets go through `input`, i.e. stdin).
 */
export function run(command, args = [], { input, inherit = false, env } = {}) {
  const needsShell = process.platform === 'win32' && ['npm', 'npx'].includes(command);
  const result = spawnSync(command, args, {
    input,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    shell: needsShell,
    stdio: inherit ? 'inherit' : ['pipe', 'pipe', 'pipe'],
  });
  return {
    ok: result.status === 0,
    status: result.status,
    stdout: (result.stdout ?? '').trim(),
    stderr: (result.stderr ?? '').trim(),
    missing: result.error?.code === 'ENOENT',
  };
}

export const sqlString = (value) => `'${String(value).replace(/'/g, "''")}'`;

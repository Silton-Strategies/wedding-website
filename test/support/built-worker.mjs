// Starts the site the way `npm run build` left it in dist/, the very bundle Cloudflare publishes, in
// Wrangler's local copy of Cloudflare's runtime. It runs on a copy of the build with its own empty database
// and made-up passwords, so the hosts' own .dev.vars and local test guests are never read or changed.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { cleanEnv, siteRoot } from './site-copy.mjs';
import { withoutTestsLock } from '../../scripts/site-name.mjs';

/** The site's own files that go into a build. A build older than any of them isn't what a publish would send. */
const SOURCES = ['src', 'content', 'public', 'event.config.ts', 'wrangler.jsonc', 'astro.config.mjs'];

function newest(path) {
  if (!existsSync(path)) return 0;
  const s = statSync(path);
  return s.isDirectory() ? Math.max(s.mtimeMs, ...readdirSync(path).map((f) => newest(join(path, f)))) : s.mtimeMs;
}

/** Why the build can't be started here, for node:test's skip option, or false when it can. */
export function notBuilt(root = siteRoot) {
  const config = join(root, 'dist', 'server', 'wrangler.json');
  if (!existsSync(config)) return 'there is no build to start yet, so run npm run build first to check it';
  if (Math.max(...SOURCES.map((f) => newest(join(root, f)))) > statSync(config).mtimeMs) return 'the build is older than the site\'s files, so it isn\'t what a publish would send. Run npm run build again to check it';
  return false;
}

const freePort = () => new Promise((done, fail) => {
  const probe = createServer().once('error', fail).listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => done(port));
  });
});

/** Starts the build and waits until its sign-in page answers. Resolves to its address, passwords and a stop. */
export async function startBuiltWorker(root = siteRoot) {
  const work = mkdtempSync(join(tmpdir(), 'built-worker-'));
  // The build keeps a copy of the hosts' .dev.vars for `npm run preview`. That copy stays behind.
  cpSync(join(root, 'dist'), join(work, 'dist'), { recursive: true, filter: (src) => !/^\.(dev\.vars|env)/.test(basename(src)) });
  const config = join(work, 'dist', 'server', 'wrangler.json');
  // On Cloudflare, the build names a missing file until the tests pass. Its build step is the deploy checks,
  // which belong to a publish, not to a run on this computer.
  const settings = JSON.parse(withoutTestsLock(readFileSync(config, 'utf8')));
  delete settings.build;
  writeFileSync(config, JSON.stringify(settings));
  const passwords = { guest: `built-${randomBytes(6).toString('hex')}`, admin: `built-admin-${randomBytes(12).toString('hex')}` };
  writeFileSync(join(work, 'dist', 'server', '.dev.vars'), `GUEST_PASSWORD="${passwords.guest}"\nADMIN_PASSWORD="${passwords.admin}"\nDEMO_MODE="false"\n`);
  // Wrangler and its helper keep their own temporary files, which go with the copy at the end.
  const scratch = join(work, 'tmp');
  mkdirSync(scratch);

  const [port, inspector] = [await freePort(), await freePort()];
  const origin = `http://localhost:${port}`;
  const args = [join(root, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--config', config, '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', String(inspector), '--persist-to', join(work, 'state'), '--show-interactive-dev-session=false'];
  // Cloudflare's own variables, like its account and token on a Cloudflare build, are left out, so this run
  // stays on this computer.
  const env = cleanEnv({ WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1', TMPDIR: scratch, TMP: scratch, TEMP: scratch });
  // Its own process group, so stopping it also stops the runtime Wrangler starts.
  const child = spawn(process.execPath, args, { cwd: work, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const exited = new Promise((done) => child.once('close', done));

  async function stop() {
    if (child.exitCode === null && child.signalCode === null) {
      try {
        if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        else process.kill(-child.pid, 'SIGKILL');
      } catch {
        // Already gone.
      }
      await Promise.race([exited, new Promise((r) => setTimeout(r, 5000).unref())]);
    }
    try {
      rmSync(work, { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // A temporary folder, which the system clears in time.
    }
  }

  // Wrangler may answer once or twice while the runtime is still loading, so a page that isn't right yet
  // gets a few more seconds before it counts.
  let last;
  let answered = 0;
  for (let i = 0; i < 120 && answered < 10 && child.exitCode === null; i++) {
    try {
      const r = await fetch(`${origin}/`, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
      if (r.status === 200) return { origin, passwords, stop, log: () => log };
      last = `${r.status}\n${(await r.text()).slice(0, 600)}`;
      answered++;
    } catch {
      // Not listening yet.
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  await stop();
  throw new Error(last
    ? `The built site started in Cloudflare's runtime on this computer, but its sign-in page answered ${last}\n${log.slice(-2000)}`
    : `The built site didn't start in Cloudflare's runtime on this computer.\n${log.slice(-3000)}`);
}

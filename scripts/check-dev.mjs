// Starts the local test server (`npm run dev`) on a copy of this site, signs in as a guest with a made-up
// password, opens the home page and one page from content/pages, and stops the server again. GitHub's
// check runs this, so an update to Astro or Cloudflare's tools that breaks `npm run dev`, or a page that
// shows signed-in guests an error, shows up as a red X instead of on a host's computer or the live site.
//
// The copy has its own .dev.vars and its own local database, so the hosts' own passwords and test guests
// in this folder are never read or changed.
//
//   node scripts/check-dev.mjs            uses a port no other program is using
//   PORT=4400 node scripts/check-dev.mjs
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CookieJar } from './cookie-jar.mjs';
import { personalFile } from './private-files.mjs';
import { tempFolder } from './real-folder.mjs';

// A fixed port could already be taken, like by the hosts' own npm run dev, and the check would then talk to
// that server instead. The system names a free one when asked for port 0, and a port given with PORT is
// tried first, so a taken one stops the check before it sends a password to someone else's server.
const free = (want) => new Promise((done, fail) => {
  const probe = createServer().once('error', fail).listen(want, 'localhost', () => {
    const { port: got } = probe.address();
    probe.close(() => done(got));
  });
});
const asked = Number(process.env.PORT) || 0;
let port;
try {
  port = await free(asked);
} catch (e) {
  if (!asked) throw e;
  console.error(`Port ${asked} is already in use, maybe by another npm run dev, so the check didn't start. Stop the program using it, or run the check with another PORT, or with none and it picks a free one.`);
  process.exit(1);
}
const base = `http://localhost:${port}`;
const root = fileURLToPath(new URL('..', import.meta.url));

// Only what the local test server reads. A host may keep files of their own in this folder that the
// repository leaves out, like a guest spreadsheet or a saved list of personal links, and those stay out of the
// system's temporary folder, where a run stopped partway could leave them.
const SITE_FILES = ['astro.config.mjs', 'event.config.ts', 'package.json', 'wrangler.jsonc', 'tsconfig.json', 'content', 'src', 'public', 'scripts'];
// The same kinds of files inside the site's own folders, which the site never shows to guests.
const keep = (src) => {
  const path = relative(root, src).split(sep).join('/');
  return path === '' || path === 'src/demo/guests.csv' || !personalFile(path);
};
// By its real path, since on Windows the system's temporary folder is often given in its short form, like
// C:\Users\RUNNER~1, which the test server refuses to serve files from.
const copy = tempFolder('check-dev-');
let cleaned = false;
let child;
/** Stops the test server and deletes the copy, once, however the run ends. */
const cleanUp = () => {
  if (cleaned) return;
  cleaned = true;
  if (child?.exitCode === null) child.kill();
  try {
    rmSync(copy, { recursive: true, force: true });
  } catch {
    // A temporary folder, which the system clears in time.
  }
};
process.once('exit', cleanUp);
// Ctrl+C, a closed terminal or a stopped job ends the run before its own cleanup below.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => {
    cleanUp();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  });
}
for (const f of SITE_FILES) if (existsSync(join(root, f))) cpSync(join(root, f), join(copy, f), { recursive: true, filter: keep });
// A junction, which Windows lets anyone make. Other systems ignore the type.
symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'), 'junction');
// Made up for this run and never printed. The admin password needs 16 characters or more.
const guestPassword = `check-${randomBytes(6).toString('hex')}`;
writeFileSync(join(copy, '.dev.vars'), `GUEST_PASSWORD="${guestPassword}"\nADMIN_PASSWORD="check-admin-${randomBytes(12).toString('hex')}"\nDEMO_MODE="false"\n`);

// Astro is started with Node directly, which works the same on Windows, where `npx` can't be started
// without a shell. --ignore-lock keeps it in the foreground and apart from any local test server the hosts
// already have running in this folder, so stopping this one leaves theirs alone.
const astro = [join(root, 'node_modules/astro/bin/astro.mjs'), 'dev', '--port', String(port), '--ignore-lock'];
child = spawn(process.execPath, astro, { cwd: copy, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
child.stdout.on('data', (d) => (log += d));
child.stderr.on('data', (d) => (log += d));

const jar = new CookieJar();
async function go(path, { form } = {}) {
  const headers = { Origin: base };
  if (jar.header) headers.Cookie = jar.header;
  const init = { headers, redirect: 'manual', signal: AbortSignal.timeout(20_000) };
  if (form) Object.assign(init, { method: 'POST', body: new URLSearchParams(form) });
  const res = await fetch(base + path, init);
  jar.take(res.headers.getSetCookie?.() ?? []);
  return { status: res.status, body: await res.text() };
}

/** The first page in content/pages that every signed-in guest may open, the one with no for: line. */
function openPage() {
  const dir = join(copy, 'content/pages');
  for (const f of existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith('.md')).sort() : []) {
    const head = /^﻿?(?:\s*\n)?---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(dir, f), 'utf8'))?.[1] ?? '';
    if (!/^for[ \t]*:/m.test(head)) return `/${f.replace(/\.md$/, '')}/`;
  }
  return undefined;
}

let failed;
try {
  let door = { status: 0, body: '' };
  // Astro moves to the next port when the one it was given is taken by the time it starts, and then the
  // server on this port is someone else's.
  let moved;
  for (let i = 0; i < 90 && door.status === 0 && !moved; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    moved = [...log.matchAll(/https?:\/\/localhost:(\d+)/g)].map((m) => Number(m[1])).find((p) => p !== port);
    if (moved) break;
    try {
      door = await go('/');
    } catch {
      // Not listening yet.
    }
  }
  if (moved) failed = { what: `the sign-in page, because port ${port} was taken and the test server started on port ${moved} instead. Run the check again, with another PORT or none`, status: 0, body: '' };
  else if (door.status !== 200) failed = { what: 'the sign-in page', ...door };
  else {
    const signIn = await go('/sign-in/', { form: { password: guestPassword, to: '/' } });
    if (signIn.status !== 302 || !jar.header) failed = { what: 'a sign-in with the guest password', ...signIn };
    else {
      for (const path of ['/', openPage()].filter(Boolean)) {
        const page = await go(path);
        if (page.status !== 200) {
          failed = { what: `${path} after signing in`, ...page };
          break;
        }
      }
    }
  }
} finally {
  if (child.exitCode === null) {
    child.kill();
    await new Promise((r) => { child.once('exit', r); setTimeout(r, 5000).unref(); });
  }
  cleanUp();
}

if (failed) {
  console.error(`npm run dev answered ${failed.status || 'nothing'} for ${failed.what} at ${base}.\n${failed.body.slice(0, 600)}\n${log.slice(-1500)}`);
  process.exit(1);
}
console.log(`npm run dev showed the sign-in page, signed in a guest and showed the signed-in pages at ${base}.`);

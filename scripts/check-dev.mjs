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
import { tempFolder } from './real-folder.mjs';

// A fixed port could already be taken, like by the hosts' own npm run dev, and the check would then talk to
// that server instead. The system names a free one when asked for port 0.
const port = Number(process.env.PORT) || await new Promise((done, fail) => {
  const probe = createServer().once('error', fail).listen(0, 'localhost', () => {
    const { port: free } = probe.address();
    probe.close(() => done(free));
  });
});
const base = `http://localhost:${port}`;
const root = fileURLToPath(new URL('..', import.meta.url));

// Everything but what the hosts made by running the site here: installed packages, builds, the local
// database and the passwords file.
const skip = /^(node_modules|dist|\.astro|\.wrangler|\.git|\.dev\.vars.*|\.env.*)$/;
// By its real path, since on Windows the system's temporary folder is often given in its short form, like
// C:\Users\RUNNER~1, which the test server refuses to serve files from.
const copy = tempFolder('check-dev-');
cpSync(root, copy, { recursive: true, filter: (src) => !skip.test(relative(root, src).split(sep)[0]) });
// A junction, which Windows lets anyone make. Other systems ignore the type.
symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'), 'junction');
// Made up for this run and never printed. The admin password needs 16 characters or more.
const guestPassword = `check-${randomBytes(6).toString('hex')}`;
writeFileSync(join(copy, '.dev.vars'), `GUEST_PASSWORD="${guestPassword}"\nADMIN_PASSWORD="check-admin-${randomBytes(12).toString('hex')}"\nDEMO_MODE="false"\n`);

// Astro is started with Node directly, which works the same on Windows, where `npx` can't be started
// without a shell. --ignore-lock keeps it in the foreground and apart from any local test server the hosts
// already have running in this folder, so stopping this one leaves theirs alone.
const astro = [join(root, 'node_modules/astro/bin/astro.mjs'), 'dev', '--port', String(port), '--ignore-lock'];
const child = spawn(process.execPath, astro, { cwd: copy, stdio: ['ignore', 'pipe', 'pipe'] });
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
  for (let i = 0; i < 90 && door.status === 0; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      door = await go('/');
    } catch {
      // Not listening yet.
    }
  }
  if (door.status !== 200) failed = { what: 'the sign-in page', ...door };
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
  try {
    rmSync(copy, { recursive: true, force: true });
  } catch {
    // A temporary folder, which the system clears in time.
  }
}

if (failed) {
  console.error(`npm run dev answered ${failed.status || 'nothing'} for ${failed.what} at ${base}.\n${failed.body.slice(0, 600)}\n${log.slice(-1500)}`);
  process.exit(1);
}
console.log(`npm run dev showed the sign-in page, signed in a guest and showed the signed-in pages at ${base}.`);

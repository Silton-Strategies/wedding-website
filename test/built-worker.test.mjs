// The other tests run the site's source in Node, with a stand-in for the database. What Cloudflare publishes
// is the bundle in dist/, run by Cloudflare's own runtime, and a bundle can build fine and still fail there,
// which shows every guest the error page until the host rolls back. So after a build, as on every Cloudflare
// build and in GitHub's check, this starts that very bundle in Wrangler's local copy of the runtime with an
// empty database, and fails if a guest can't sign in and see the home page.
//
// In the kit itself, it also runs `npm run smoke` against that build from start to finish. The docs send hosts
// and their assistants to smoke, so it must pass on an untouched kit, or they'd distrust a working site.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { CookieJar } from '../scripts/cookie-jar.mjs';
import { notBuilt, startBuiltWorker } from './support/built-worker.mjs';
import { cleanEnv, siteRoot } from './support/site-copy.mjs';
import { kitCopy } from './support/sample-shape.mjs';

const why = (out) => `The site built, but it doesn't work when started the way Cloudflare runs it, so it must not be published. What happened:\n${out}`;

function run(cmd, args, opts) {
  const child = spawn(cmd, args, opts);
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

describe('the built site, started as Cloudflare runs it', { skip: notBuilt(), timeout: 300_000 }, () => {
  let worker;
  before(async () => {
    worker = await startBuiltWorker();
  });
  after(async () => {
    await worker?.stop();
  });

  test('shows the sign-in page, signs in a guest and shows the home page', async () => {
    const jar = new CookieJar();
    const go = async (path, form) => {
      const headers = { Origin: worker.origin };
      if (jar.header) headers.Cookie = jar.header;
      const init = { headers, redirect: 'manual', signal: AbortSignal.timeout(30_000) };
      if (form) Object.assign(init, { method: 'POST', body: new URLSearchParams(form) });
      const res = await fetch(worker.origin + path, init);
      jar.take(res.headers.getSetCookie?.() ?? []);
      return { status: res.status, body: await res.text() };
    };
    const signIn = await go('/sign-in/', { password: worker.passwords.guest, to: '/' });
    assert.ok(signIn.status === 302 && jar.header, why(`A sign-in with the guest password answered ${signIn.status}.\n${signIn.body.slice(0, 600)}\n${worker.log().slice(-2000)}`));
    const home = await go('/');
    assert.ok(home.status === 200 && !home.body.includes('name="password"'), why(`The home page answered ${home.status} after signing in.\n${home.body.slice(0, 600)}\n${worker.log().slice(-2000)}`));
  });

  test('passes npm run smoke', { skip: !kitCopy && 'the kit runs smoke on every change, so a family\'s publish needs only the check above' }, async () => {
    const env = cleanEnv({ BASE: worker.origin, GUEST_PASSWORD: worker.passwords.guest, ADMIN_PASSWORD: worker.passwords.admin });
    const r = await run(process.execPath, [join(siteRoot, 'scripts', 'smoke.mjs')], { cwd: siteRoot, env });
    assert.equal(r.code, 0, `npm run smoke failed on the built site:\n${r.out.split('\n').filter((l) => !l.startsWith('ok')).join('\n')}\n\n${worker.log().slice(-2000)}`);
  });
});

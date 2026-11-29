// Guards for what reaches Cloudflare's logs and search engines: a personal link's first step, whose
// address holds the link's code, still shows its button when the database fails and writes no log line,
// so the code is never stored with one; and robots.txt lets crawlers fetch pages, so they see that every
// page says noindex. Each one fails if the problem it guards against comes back.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { onRequest } = await import('../src/middleware.ts');
const { GET: robots } = await import('../src/pages/robots.txt.ts');
const container = await experimental_AstroContainer.create();

const down = () => { throw new Error('D1_ERROR: simulated outage'); };
const outage = () => { globalThis.testEnv = { DB: { prepare: down, batch: down }, DEMO_MODE: 'false', GUEST_PASSWORD: 'paper lantern garden', ADMIN_PASSWORD: 'throwaway-admin-password-one' }; };

function ctx(path, method = 'GET') {
  const url = new URL(`https://x.test${path}`);
  return {
    url, routePattern: path,
    request: new Request(url, { method, headers: method === 'GET' || method === 'HEAD' ? {} : { origin: 'https://x.test' } }),
    cookies: { get: () => undefined, set() {}, delete() {} },
    locals: {},
    redirect: (to, status = 302) => new Response(null, { status, headers: { Location: to } }),
  };
}

/** Runs `fn` and returns every line it wrote to the error and warning logs. */
async function logged(fn) {
  const lines = [];
  const real = { error: console.error, warn: console.warn };
  console.error = (...a) => lines.push(a.join(' '));
  console.warn = (...a) => lines.push(a.join(' '));
  try { await fn(); } finally { Object.assign(console, real); }
  return lines;
}

test('a personal link’s first step shows its button with the database down, and logs nothing', async () => {
  outage();
  const code = 'made-up-link-code-0001';
  for (const path of [`/invitation/${code}`, `/invitation/${code}/`]) {
    for (const method of ['GET', 'HEAD']) {
      const c = ctx(path, method);
      let res;
      const lines = await logged(async () => { res = await onRequest(c, async () => new Response('the button')); });
      assert.equal(await res.text(), 'the button', `${method} ${path}`);
      assert.equal(c.locals.session, null);
      assert.equal(res.headers.get('Cache-Control'), 'no-store');
      assert.deepEqual(lines, []);
    }
  }
  // The page itself reads nothing from the database to show the button.
  const page = (await import('../src/pages/invitation/[code].astro')).default;
  const lines = await logged(async () => {
    const res = await container.renderToResponse(page, { request: new Request(`https://x.test/invitation/${code}/`), locals: { session: null }, params: { code } });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /action="\/invitation\/open\/"/);
  });
  assert.deepEqual(lines, []);
});

test('the button’s own step and every other page still fail loudly when the database is down', async () => {
  outage();
  await assert.rejects(onRequest(ctx('/invitation/open/', 'POST'), async () => new Response('page')));
  await assert.rejects(onRequest(ctx('/rsvp/'), async () => new Response('page')));
  await assert.rejects(onRequest(ctx('/invitation/made-up-link-code-0001/more/'), async () => new Response('page')));
});

test('robots.txt lets crawlers fetch pages, so they read each page’s noindex', async () => {
  const res = await robots();
  assert.match(res.headers.get('Content-Type'), /^text\/plain/);
  const body = await res.text();
  assert.match(body, /^User-agent: \*$/m);
  assert.doesNotMatch(body, /^Disallow:\s*\S/m);
});

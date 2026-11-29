// Guards for the addresses the doors answer at: a visit over plain http goes to the same address on
// https before anything is read, except on the computer the site is being tried out on; and a password
// sent to a door by another spelling of its address, like "//sign-in/" or "/%73ign-in/", isn't checked
// or counted, so a rate-limiting rule on the doors' own addresses covers every try. Each one fails if
// the problem it guards against comes back.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const { onRequest } = await import('../src/middleware.ts');
const container = await experimental_AstroContainer.create();
const page = async (name) => (await import(`../src/pages/${name}.astro`)).default;

// Throwaway passwords made up for these tests.
const GUEST = 'paper lantern garden';
const ADMIN = 'throwaway-admin-password-one';

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN };
  await ensureSchema();
}
const count = (sql) => globalThis.testEnv.DB.sqlite.prepare(sql).get().n;

// A stand-in for the request context Astro hands the middleware, and a `next` that notes it was called.
function ctx(href, { method = 'GET', body } = {}) {
  const url = new URL(href);
  return {
    url, routePattern: url.pathname,
    request: new Request(url, { method, body, headers: body ? { 'content-type': 'application/x-www-form-urlencoded' } : {} }),
    cookies: { get: () => undefined, set() {}, delete() {} },
    locals: {},
    redirect: () => { throw new Error('the middleware makes its own redirects'); },
  };
}
function spy() {
  const sent = [];
  return { sent, next: async (to) => { sent.push(to); return new Response('page'); } };
}

test('plain http goes to https before anything is read, except on the computer the site is tried out on', async () => {
  await site();
  const cases = [
    ['http://x.test/', 'https://x.test/'],
    ['http://x.test/rsvp/?a=1', 'https://x.test/rsvp/?a=1'],
    ['http://x.test/invitation/made-up-code/', 'https://x.test/invitation/made-up-code/'],
    ['http://www.x.test/sign-in/', 'https://x.test/sign-in/'],
    ['http://x.test:8080/admin/', 'https://x.test/admin/'],
  ];
  for (const [from, to] of cases) {
    for (const method of ['GET', 'POST']) {
      const door = spy();
      const res = await onRequest(ctx(from, { method, body: method === 'POST' ? `password=${encodeURIComponent(GUEST)}` : undefined }), door.next);
      assert.equal(res.status, 308, `${method} ${from}`);
      assert.equal(res.headers.get('Location'), to, `${method} ${from}`);
      assert.deepEqual(door.sent, [], 'no page is shown and no password is read');
      assert.equal(res.headers.get('Cache-Control'), 'no-store');
      assert.ok(res.headers.get('Strict-Transport-Security'));
    }
  }
  assert.equal(count('SELECT COUNT(*) AS n FROM attempts'), 0);

  // On https nothing moves, and neither does a site tried out at home.
  for (const href of ['https://x.test/rsvp/', 'http://localhost:8787/rsvp/', 'http://127.0.0.1:4321/', 'http://[::1]:8787/']) {
    const door = spy();
    const res = await onRequest(ctx(href), door.next);
    assert.notEqual(res.status, 308, href);
    assert.equal(door.sent.length, 1, href);
  }
});

/** Sends a password to a door at one spelling of its address, as Astro would hand it to the door. */
async function send(name, path, password) {
  const res = await container.renderToResponse(await page(name), {
    request: new Request(`https://x.test${path}`, {
      method: 'POST', body: new URLSearchParams({ password, to: '/' }),
      headers: { 'cf-connecting-ip': '192.0.2.70', 'content-type': 'application/x-www-form-urlencoded', origin: 'https://x.test' },
    }),
    locals: { session: null, returnTo: '/' },
  });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  return { status: res.status, set, html: res.status === 302 ? '' : await res.text() };
}

test('a password sent to another spelling of a door’s address isn’t checked or counted', async () => {
  await site();
  const doors = [
    ['sign-in', GUEST, ['//sign-in/', '/%73ign-in/', '/sign-%69n/', '//sign-in', '/sign-in//']],
    ['admin/sign-in', ADMIN, ['/admin//sign-in/', '//admin/sign-in/', '/%61dmin/sign-in/', '/admin/%73ign-in/', '/admin/sign-in//']],
  ];
  for (const [name, password, spellings] of doors) {
    for (const path of spellings) {
      const res = await send(name, path, password);
      assert.equal(res.status, 400, path);
      assert.doesNotMatch(res.set, /__Host-site=/, path);
      assert.match(res.html, /enter the (admin )?password once more/, path);
      // The form it shows goes to the door's own address.
      assert.match(res.html, new RegExp(`<form method="post" action="/${name}/"`), path);
    }
  }
  assert.equal(count('SELECT COUNT(*) AS n FROM attempts'), 0, 'nothing was counted');

  // The doors' own addresses, with or without the last slash, check the password as always.
  for (const [name, password] of doors) {
    for (const path of [`/${name}/`, `/${name}`]) {
      const res = await send(name, path, password);
      assert.equal(res.status, 302, path);
      assert.match(res.set, /__Host-site=/, path);
    }
  }
});

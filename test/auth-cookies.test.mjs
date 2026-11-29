// Guards for remembered sign-ins and admin addresses: a browser keeps its sign-in cookie for two days
// after the sign-in ends, so the doors can let it past the caps across everyone, while every page
// still refuses it once the sign-in has ended; a browser that drops the cookie at its Expires is a
// stranger again; and a guest page whose name starts with "admin" is a guest page. Each one fails
// if the problem it guards against comes back.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const auth = await import('../src/lib/auth.ts');
const { GUEST_UNTIL } = await import('../src/lib/config.ts');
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

const realNow = Date.now;
let at = Date.parse('2026-06-01T07:00:00Z');
Date.now = () => at;
const hours = (n) => n * 3600_000;
test.after(() => { Date.now = realNow; });

/**
 * A browser's cookie store for the sign-in cookie: it keeps what the site sets and, as browsers do,
 * stops sending it once its Expires has passed.
 */
class Browser {
  take(setCookie) {
    const line = setCookie.split('\n').find((l) => l.startsWith('__Host-site='));
    if (!line) return;
    this.value = line.split(';')[0].slice('__Host-site='.length);
    this.expires = Date.parse(/;\s*Expires=([^;]+)/i.exec(line)[1]);
  }
  get cookie() { return this.value && Date.now() < this.expires ? `__Host-site=${this.value}` : undefined; }
}

/** Renders a door as the middleware would hand it over, with what the browser sends. */
async function door(name, { method = 'GET', form, browser, ip, path = `/${name}/` }) {
  const cookie = browser?.cookie;
  const headers = { 'cf-connecting-ip': ip, ...(cookie ? { cookie } : {}) };
  if (form) headers['content-type'] = 'application/x-www-form-urlencoded';
  const request = new Request(`https://x.test${path}`, { method, headers, body: form ? new URLSearchParams(form) : undefined });
  const jar = { get: () => (cookie ? { value: cookie.split('=')[1] } : undefined) };
  const session = await auth.readSession(jar, new URL(request.url));
  const res = await container.renderToResponse(await page(name), { request, locals: { session, returnTo: path }, params: {} });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  browser?.take(set);
  return { res, session, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}

/** Strangers on many addresses send wrong passwords until a door's cap across everyone is full for this ten-minute block. */
const stranger = (n) => new Request('https://x.test/', { method: 'POST', headers: { 'cf-connecting-ip': `198.51.100.${n}` } });
async function fillAdminCap() {
  for (let n = 0; n < 10; n++) await Promise.all(Array.from({ length: auth.ADMIN_PER_VISITOR }, () => auth.adminTry(stranger(n))));
}
async function fillGuestCap() {
  for (let n = 0; n < 5; n++) await Promise.all(Array.from({ length: auth.GUEST_PER_VISITOR }, () => auth.guestTry(stranger(n))));
}

/** Where the middleware sends a request carrying what the browser holds. */
async function routed(path, browser) {
  const sent = [];
  const url = new URL(`https://x.test${path}`);
  const cookie = browser?.cookie;
  await onRequest({
    url, routePattern: path,
    request: new Request(url),
    cookies: { get: () => (cookie ? { value: cookie.split('=')[1] } : undefined), set() {}, delete() {} },
    locals: {},
    redirect: (to, status = 302) => new Response(null, { status, headers: { Location: to } }),
  }, async (to) => { sent.push(to); return new Response('page'); });
  return sent[0];
}

test('a host’s browser is let past the admin cap across everyone after its 12 hours, but never into the admin pages', async () => {
  await site();
  const host = new Browser();
  // The host signs in at home at 7 am.
  const signIn = await door('admin/sign-in', { method: 'POST', form: { password: ADMIN, to: '/admin/' }, browser: host, ip: '192.0.2.10' });
  assert.equal(signIn.res.status, 302);
  assert.ok(host.expires >= Date.now() + hours(12) + hours(48), 'the browser keeps the cookie two days past the sign-in’s end');
  assert.equal(await routed('/admin/', host), undefined, 'signed in, the admin page is shown');

  // At the evening party, more than 12 hours later, on the venue's network, strangers fill the cap.
  at += hours(13);
  await fillAdminCap();
  assert.ok(host.cookie, 'the browser still sends the cookie');
  // The ended sign-in opens nothing: the middleware shows the door, and the door shows its form.
  assert.equal(await routed('/admin/', host), `/admin/sign-in/?${auth.IN_PLACE}`);
  assert.equal(await routed('/admin/guest-list/', host), `/admin/sign-in/?${auth.IN_PLACE}`);
  const form = await door('admin/sign-in', { browser: host, ip: '203.0.113.50' });
  assert.equal(form.session, null);
  assert.equal(form.res.status, 200);
  assert.match(form.html, /name="password"/);
  // A stranger at the venue waits, and the host, with the right password, gets in.
  const venue = await door('admin/sign-in', { method: 'POST', form: { password: ADMIN, to: '/admin/' }, ip: '203.0.113.50' });
  assert.equal(venue.res.status, 429);
  assert.match(venue.html, /A browser or network that signed in here in the last two days isn’t held up by this/);
  const back = await door('admin/sign-in', { method: 'POST', form: { password: ADMIN, to: '/admin/' }, browser: host, ip: '203.0.113.50' });
  assert.equal(back.res.status, 302);
  assert.equal(back.res.headers.get('Location'), '/admin/');
});

test('a browser that dropped the cookie at its Expires is a stranger again, and the site refuses one kept past it', async () => {
  await site();
  const host = new Browser();
  await door('admin/sign-in', { method: 'POST', form: { password: ADMIN, to: '/admin/' }, browser: host, ip: '192.0.2.11' });
  const kept = host.value;
  // Past the Expires the browser no longer sends it, and the venue network never signed in.
  at = host.expires + 60_000;
  await fillAdminCap();
  assert.equal(host.cookie, undefined);
  assert.equal((await door('admin/sign-in', { method: 'POST', form: { password: ADMIN, to: '/admin/' }, browser: host, ip: '203.0.113.51' })).res.status, 429);
  // A browser that kept sending the old cookie anyway gets no room either, and no admin page.
  const stubborn = { cookie: `__Host-site=${kept}`, take() {} };
  assert.equal((await door('admin/sign-in', { method: 'POST', form: { password: ADMIN, to: '/admin/' }, browser: stubborn, ip: '203.0.113.52' })).res.status, 429);
  assert.equal(await routed('/admin/', stubborn), `/admin/sign-in/?${auth.IN_PLACE}`);
});

test('a guest’s browser is let past the guest cap across everyone after its sign-in ended, but never into the site', async () => {
  await site();
  // A guest signs in a day before guest sign-ins stop lasting until after the events.
  at = GUEST_UNTIL - hours(24);
  const guest = new Browser();
  const signIn = await door('sign-in', { method: 'POST', form: { password: GUEST, to: '/' }, browser: guest, ip: '192.0.2.12' });
  assert.equal(signIn.res.status, 302);
  const ends = Date.now() + hours(48);
  assert.ok(guest.expires >= ends + hours(48));
  // A day after the sign-in ended, strangers fill the cap.
  at = ends + hours(24);
  await fillGuestCap();
  assert.equal(await routed('/', guest), `/sign-in/?${auth.IN_PLACE}`);
  const form = await door('sign-in', { browser: guest, ip: '203.0.113.53', path: '/' });
  assert.equal(form.res.status, 200);
  assert.equal((await door('sign-in', { method: 'POST', form: { password: GUEST, to: '/' }, ip: '203.0.113.53' })).res.status, 429);
  assert.equal((await door('sign-in', { method: 'POST', form: { password: GUEST, to: '/' }, browser: guest, ip: '203.0.113.53' })).res.status, 302);
});

test('a guest page whose name starts with “admin” is a guest page, and only /admin and what is under it are admin pages', async () => {
  await site();
  const guest = new Browser();
  at = Date.parse('2026-06-01T07:00:00Z');
  await door('sign-in', { method: 'POST', form: { password: GUEST, to: '/' }, browser: guest, ip: '192.0.2.13' });
  for (const p of ['/admin-notes/', '/administration/', '/admin-notes']) {
    assert.equal(await routed(p, guest), undefined, `${p} is shown to a signed-in guest`);
    assert.equal(await routed(p), `/sign-in/?${auth.IN_PLACE}`, `${p} gets the guest door, not the admin one`);
  }
  for (const p of ['/admin', '/admin/', '/admin/settings/']) assert.equal(await routed(p, guest), `/admin/sign-in/?${auth.IN_PLACE}`, p);
  // Signing in from such a page goes back to it.
  const back = await door('sign-in', { method: 'POST', form: { password: GUEST, to: '/admin-notes/' }, ip: '192.0.2.14' });
  assert.equal(back.res.headers.get('Location'), '/admin-notes/');
  const fromAdmin = await door('sign-in', { method: 'POST', form: { password: GUEST, to: '/admin?x=1' }, ip: '192.0.2.15' });
  assert.equal(fromAdmin.res.headers.get('Location'), '/');
});

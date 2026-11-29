// Guards for the sign-in doors as a whole: passwords are checked only at the doors' own addresses,
// so a rate-limiting rule on those addresses covers every try; a refused try writes nothing; a new
// signing key takes effect at once and sign-ins made just after it last; a real personal link is
// never turned away by a cap; and the doors say when a visitor was signed out. Each one fails if
// the problem it guards against comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import { holdClock } from './support/clock.mjs';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, signEveryoneOut } = await import('../src/lib/admin.ts');
const auth = await import('../src/lib/auth.ts');
const { onRequest } = await import('../src/middleware.ts');
const { GET: robots } = await import('../src/pages/robots.txt.ts');
const page = async (name) => (await import(`../src/pages/${name}.astro`)).default;
const container = await experimental_AstroContainer.create();

// The caps count by ten-minute block and by day, so the clock holds still through every test here (support/clock.mjs).
holdClock();

// Throwaway passwords made up for these tests.
const GUEST = 'paper lantern garden';
const ADMIN = 'throwaway-admin-password-one';
const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN };
  await ensureSchema();
}
const count = (sql) => globalThis.testEnv.DB.sqlite.prepare(sql).get().n;

/** Runs `fn` with the clock moved on by `minutes`. */
async function later(minutes, fn) {
  const real = Date.now;
  const at = real() + minutes * 60_000;
  Date.now = () => at;
  try { return await fn(); } finally { Date.now = real; }
}

/** Renders a page as the middleware would hand it over. */
async function render(name, { session = null, path = '/', returnTo = path, method = 'GET', form, cookie, ip = '192.0.2.1', params } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': ip, ...(cookie ? { cookie } : {}) } };
  if (form) init.body = new URLSearchParams(Object.entries(form));
  if (form) init.headers['content-type'] = 'application/x-www-form-urlencoded';
  const res = await container.renderToResponse(await page(name), {
    request: new Request(`https://x.test${path}`, init),
    locals: { session, returnTo },
    params,
  });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])].join('\n');
  return { res, set, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ');

// A stand-in for the request context Astro hands the middleware, and a `next` that notes where it was sent.
function ctx(path, { method = 'GET', routePattern = path } = {}) {
  const url = new URL(`https://x.test${path}`);
  return {
    url, routePattern,
    request: new Request(url, { method, headers: method === 'GET' ? {} : { origin: 'https://x.test' } }),
    cookies: { get: () => undefined, set() {}, delete() {} },
    locals: {},
    redirect: (to, status = 302) => new Response(null, { status, headers: { Location: to } }),
  };
}
function spy() {
  const sent = [];
  const next = async (to) => { sent.push(to); return new Response('page'); };
  return { sent, next };
}

test('a password sent to any address but a door’s own isn’t checked, so a rule on those addresses covers every try', async () => {
  await site();
  const guestDoor = spy();
  await onRequest(ctx('/totally/made-up/path/', { method: 'POST' }), guestDoor.next);
  assert.deepEqual(guestDoor.sent, [`/sign-in/?${auth.IN_PLACE}`]);
  const adminDoor = spy();
  await onRequest(ctx('/admin/whatever-here/', { method: 'POST' }), adminDoor.next);
  assert.deepEqual(adminDoor.sent, [`/admin/sign-in/?${auth.IN_PLACE}`]);
  // The doors' own addresses are shown as they are.
  for (const p of ['/sign-in/', '/admin/sign-in/']) {
    const direct = spy();
    await onRequest(ctx(p, { method: 'POST' }), direct.next);
    assert.deepEqual(direct.sent, [undefined], p);
  }

  // Shown in place, the guest door takes the right password without checking it, and counts nothing.
  const inPlace = await render('sign-in', { path: `/sign-in/?${auth.IN_PLACE}`, returnTo: '/rsvp/', method: 'POST', form: { password: GUEST } });
  assert.equal(inPlace.res.status, 400);
  assert.doesNotMatch(inPlace.set, /__Host-site=/);
  assert.equal(count('SELECT COUNT(*) AS n FROM attempts'), 0);
  // Its form goes to the door's own address, with the page to come back to.
  assert.match(inPlace.html, /<form method="post" action="\/sign-in\/"/);
  assert.match(inPlace.html, /name="to" value="\/rsvp\/"/);
  const adminInPlace = await render('admin/sign-in', { path: `/admin/sign-in/?${auth.IN_PLACE}`, returnTo: '/admin/settings/', method: 'POST', form: { password: ADMIN } });
  assert.equal(adminInPlace.res.status, 400);
  assert.doesNotMatch(adminInPlace.set, /__Host-site=/);
  assert.match(adminInPlace.html, /action="\/admin\/sign-in\/"/);

  // At the door's own address, the password is checked and the visitor goes back to their page.
  const atDoor = await render('sign-in', { path: '/sign-in/', method: 'POST', form: { password: GUEST, to: '/rsvp/' } });
  assert.equal(atDoor.res.status, 302);
  assert.equal(atDoor.res.headers.get('Location'), '/rsvp/');
  const crafted = await render('sign-in', { path: '/sign-in/', method: 'POST', form: { password: GUEST, to: '//elsewhere.example/' } });
  assert.equal(crafted.res.headers.get('Location'), '/');
  const admin = await render('admin/sign-in', { path: '/admin/sign-in/', method: 'POST', form: { password: ADMIN, to: '/admin/settings/' } });
  assert.equal(admin.res.headers.get('Location'), '/admin/settings/');
});

test('a burst of tries over a cap writes nothing past the cap, and a try counts on all its caps or none', async () => {
  await site();
  await Promise.all(Array.from({ length: 600 }, (_, n) => auth.guestTry(new Request('https://x.test/', { headers: { 'cf-connecting-ip': `2001:db8:${n.toString(16)}::1` } }))));
  assert.equal(count("SELECT MAX(count) AS n FROM attempts WHERE bucket LIKE 'guest-pw:all:%'"), auth.GUEST_ALL_PER_WINDOW);
  // Only the tries let through left a count for their visitor.
  assert.equal(count("SELECT COUNT(DISTINCT bucket) AS n FROM attempts WHERE bucket LIKE 'guest-pw:%' AND bucket NOT LIKE 'guest-pw:all:%'"), auth.GUEST_ALL_PER_WINDOW);

  // One cap with one try left and one with room: the try counts on both.
  const pair = [{ bucket: 'test:a', perDay: 2 }, { bucket: 'test:b', perDay: 5 }];
  assert.equal((await auth.takeTry(pair)).allowed, true);
  assert.equal((await auth.takeTry(pair)).allowed, true);
  const refused = await auth.takeTry(pair);
  assert.equal(refused.allowed, false);
  assert.equal(count("SELECT count AS n FROM attempts WHERE bucket = 'test:a'"), 2);
  assert.equal(count("SELECT count AS n FROM attempts WHERE bucket = 'test:b'"), 2);
});

/** A cookie made by another running copy of the site that holds `raw` as its key. */
function madeElsewhere(raw, role, secret) {
  const key = Buffer.from(raw, 'base64url');
  const v = createHmac('sha256', key).update(`pw:${secret}`).digest().subarray(0, 6).toString('hex');
  const body = Buffer.from(JSON.stringify({ r: role, v, exp: Date.now() + 3600_000 })).toString('base64url');
  return `${body}.${createHmac('sha256', key).update(body).digest('base64url')}`;
}
const jar = (value) => ({ get: () => (value ? { value } : undefined) });
const url = new URL('https://x.test/');
async function cookieFor(role) {
  let value;
  await auth.startSession({ set: (_, v) => { value = v; } }, url, role);
  return value;
}

test('a new signing key ends old sign-ins at once, and sign-ins made just after it last', async () => {
  await site();
  const before = await cookieFor('admin');
  assert.ok(await auth.readSession(jar(before), url));
  await auth.replaceSigningKey();
  assert.equal(await auth.readSession(jar(before), url), null);
  const after = await cookieFor('admin');
  assert.ok(await later(2, () => auth.readSession(jar(after), url)), 'a sign-in made right after the new key is still good a minute later');

  // Sign everyone out, then sign straight back in: the new sign-in outlasts this copy's next look at the key.
  const beforeSignOut = await cookieFor('guest');
  await signEveryoneOut();
  assert.equal(await auth.readSession(jar(beforeSignOut), url), null, 'Sign everyone out ends a sign-in made before it at once');
  const again = await cookieFor('guest');
  assert.ok(await later(2, () => auth.readSession(jar(again), url)));

  // Another running copy replaces the key: a cookie it makes works here within seconds, without waiting
  // for this copy's next look a minute on. (This copy last read the key at the two-minute mark above.)
  const raw = randomBytes(32).toString('base64url');
  await db().prepare("UPDATE settings SET value = ? WHERE key = 'signing_key'").bind(raw).run();
  assert.ok(await later(2.1, () => auth.readSession(jar(madeElsewhere(raw, 'admin', ADMIN)), url)));
});

test('a real personal link works however many made-up codes came from the same network', async () => {
  await site();
  await importGuests([header, ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const code = 'test-code-made-up';
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await auth.sha256(`link:${code}`), 'H1').run();
  const tap = (c, ip = '192.0.2.70') => render('invitation/[code]', { path: '/invitation/open/', method: 'POST', form: { code: c }, ip, params: { code: 'open' } });
  for (let i = 0; i < 60; i++) assert.equal((await tap(`made-up-${i}`)).res.status, 404);
  const limited = await tap('made-up-again');
  assert.equal(limited.res.status, 429);
  assert.match(text(limited.html), /Too many tries today/);
  const real = await tap(code);
  assert.equal(real.res.status, 302);
  assert.match(real.set, /__Host-site=/);
  // A tap on the old kind of form, with the code only in the address, still works.
  const fromAddress = await render('invitation/[code]', { path: `/invitation/${code}/`, method: 'POST', form: {}, ip: '192.0.2.70', params: { code } });
  assert.equal(fromAddress.res.status, 302);

  // The page keeps the code in its form, takes it out of the address bar, and says the link is like a key.
  const shown = await render('invitation/[code]', { path: `/invitation/${code}/`, params: { code } });
  assert.match(shown.html, /<form method="post" action="\/invitation\/open\/"/);
  assert.match(shown.html, new RegExp(`name="code" value="${code}"`));
  assert.match(shown.html, /history\.replaceState\(null, '', '\/invitation\/'\)/);
  assert.match(text(shown.html), /This link works like a key to your invitation/);
});

test('the doors say when a visitor was signed out, and what they sent wasn’t saved', async () => {
  await site();
  const signedOut = await render('sign-in', { path: `/sign-in/?${auth.IN_PLACE}`, returnTo: '/', cookie: '__Host-signed-out=1' });
  assert.match(text(signedOut.html), /You’re signed out\./);
  assert.match(signedOut.set, /__Host-signed-out=deleted;.*Expires=Thu, 01 Jan 1970/);
  const plain = await render('sign-in', { path: `/sign-in/?${auth.IN_PLACE}`, returnTo: '/' });
  assert.doesNotMatch(text(plain.html), /signed out/);

  // An admin whose sign-in ended sends a settings form and lands on the admin door.
  const admin = await render('admin/sign-in', { path: `/admin/sign-in/?${auth.IN_PLACE}`, returnTo: '/admin/settings/', method: 'POST', form: { rsvp_closed: 'on' } });
  assert.equal(admin.res.status, 401);
  assert.match(text(admin.html), /You were signed out, so what you sent wasn’t saved/);
  assert.match(admin.html, /name="to" value="\/admin\/settings\/"/);
});

// A crawler kept out of a page never reads its noindex, and can still list its address from links elsewhere.
test('robots.txt lets crawlers read each page\'s noindex, and anyone can read it', async () => {
  const res = await robots();
  assert.match(res.headers.get('Content-Type'), /^text\/plain/);
  assert.equal(await res.text(), 'User-agent: *\nDisallow:\n');
  await site();
  const open = spy();
  await onRequest(ctx('/robots.txt'), open.next);
  assert.deepEqual(open.sent, [undefined]);
});

test('when the database fails, the error page still goes out with the site’s safety headers', async () => {
  const down = () => { throw new Error('D1_ERROR: simulated outage'); };
  globalThis.testEnv = { DB: { prepare: down, batch: down }, DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN };
  // The page itself fails, so Astro moves on to its error page.
  await assert.rejects(onRequest(ctx('/rsvp/'), async () => new Response('page')));
  const res = await onRequest(ctx('/rsvp/', { routePattern: '/500' }), async () => new Response('Something went wrong', { status: 500 }));
  assert.equal(res.status, 500);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.match(res.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
});

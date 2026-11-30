// Guards for a database that isn't answering: a shared-password or host sign-in still gets the home page,
// the content pages, the not-found page, calendar files and photos, with only what the shared password
// opens, so a guest on the way can find the time and place. A personal link sign-in gets the error page,
// because the shared view would show a household events it isn't invited to and leave out its own. Nothing
// read from the database, no private address, no invite-only event and no admin page is shown then, and
// every lock-out (a removed household, a new link, a changed password, Sign everyone out) holds again as
// soon as the database answers. Each one fails if the problem it guards against comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { ADMIN, GUEST, NEW_ADMIN, NEW_GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, setSetting, SiteSetupError } = await import('../src/lib/db.ts');
const auth = await import('../src/lib/auth.ts');
const { site } = await import('../src/lib/config.ts');
const { onRequest } = await import('../src/middleware.ts');
const container = await experimental_AstroContainer.create();

const realNow = Date.now;
let at = Date.parse('2026-06-01T07:00:00Z');
Date.now = () => at;
test.after(() => { Date.now = realNow; });
/** Past the minute a running copy trusts the signing key it read, so checking a cookie asks the database. */
const laterOn = () => { at += 5 * 60_000; };

let d1;
const real = {};
async function fresh(extra = {}) {
  d1 = fakeD1();
  Object.assign(real, { prepare: d1.prepare, batch: d1.batch });
  globalThis.testEnv = { DB: d1, DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN, ...extra };
  await ensureSchema();
}
const down = () => { throw new Error('D1_ERROR: simulated outage'); };
const outage = () => { d1.prepare = down; d1.batch = down; };
const answers = () => Object.assign(d1, real);

const CODE_HASH = 'a1b2c3d4e5f6'.padEnd(64, '0');
async function household(id = 'h-test', hash = CODE_HASH) {
  await db().prepare("INSERT INTO households (id, name, code_hash, status) VALUES (?, 'The Test family', ?, 'invited')").bind(id, hash).run();
}

/** A sign-in cookie the site made, as the browser would send it back. */
async function signIn(role, ...more) {
  const jar = { set(_, value) { this.value = value; } };
  await auth.startSession(jar, new URL('https://x.test/'), role, ...more);
  return jar.value;
}

/** What the middleware does with a request that carries `cookie`. */
async function visit(path, cookie, { routePattern = path, method = 'GET' } = {}) {
  const url = new URL(`https://x.test${path}`);
  const c = {
    url, routePattern,
    request: new Request(url, { method, headers: method === 'GET' || method === 'HEAD' ? {} : { origin: 'https://x.test' } }),
    cookies: { get: () => (cookie ? { value: cookie } : undefined), set() {}, delete() {} },
    locals: {},
    redirect: (to, status = 302) => new Response(null, { status, headers: { Location: to } }),
  };
  const sent = [];
  const lines = [];
  const was = console.error;
  console.error = (...a) => lines.push(a.join(' '));
  try {
    const res = await onRequest(c, async (to) => { sent.push(to); return new Response('page'); });
    return { res, sent, locals: c.locals, lines };
  } finally {
    console.error = was;
  }
}

/** True when the middleware refused to show the page and left it to the error page. */
async function refused(path, cookie, options) {
  const was = console.error;
  console.error = () => {};
  try {
    await onRequest({
      url: new URL(`https://x.test${path}`), routePattern: options?.routePattern ?? path,
      request: new Request(`https://x.test${path}`, { method: options?.method ?? 'GET', headers: options?.method === 'POST' ? { origin: 'https://x.test' } : {} }),
      cookies: { get: () => (cookie ? { value: cookie } : undefined), set() {}, delete() {} },
      locals: {},
      redirect: (to, status = 302) => new Response(null, { status, headers: { Location: to } }),
    }, async () => new Response('page'));
    return false;
  } catch {
    return true;
  } finally {
    console.error = was;
  }
}

test('with the database down, a signed-in guest still gets the home page with only the shared details', async () => {
  await fresh();
  const guest = await signIn('guest', undefined, undefined, 'sign-in-id-1');
  laterOn();
  outage();
  for (const [path, routePattern] of [['/', '/'], ['/travel/', '/[page]'], ['/no-such-page/', '/404'], ['/calendar/service.ics', '/calendar/[slug].ics'], ['/photos/a.jpg', '/photos/[name]']]) {
    const { sent, locals, lines, res } = await visit(path, guest, { routePattern });
    assert.deepEqual(sent, [undefined], `${path} shows the page itself`);
    assert.equal(locals.withoutDatabase, true);
    assert.deepEqual(locals.session, { r: 'guest', v: '', exp: locals.session.exp, i: 'sign-in-id-1' });
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.equal(lines.length, 1, 'the failure is still in the logs');
    assert.match(lines[0], /Shown without the database: Error: D1_ERROR: simulated outage/);
  }
  // HEAD as well as GET.
  assert.deepEqual((await visit('/', guest, { method: 'HEAD' })).sent, [undefined]);
});

test('a host sign-in opens no more than the shared password while the database is down', async () => {
  await fresh();
  const host = await signIn('admin');
  laterOn();
  outage();
  const { locals, sent } = await visit('/', host);
  assert.deepEqual(sent, [undefined]);
  assert.equal(locals.session.r, 'guest');
  assert.equal(locals.session.h, undefined);
  assert.equal(locals.session.i, undefined);
});

test('a personal link sign-in gets the error page while the database is down, never the shared view', async () => {
  // The shared view shows the public events, which a household may not be invited to, and leaves out the
  // invite-only ones it is invited to. Only the database says which are its own.
  await fresh();
  await household();
  const home = await signIn('household', 'h-test', CODE_HASH);
  laterOn();
  outage();
  for (const [path, routePattern] of [['/', '/'], ['/travel/', '/[page]'], ['/no-such-page/', '/404'], ['/calendar/service.ics', '/calendar/[slug].ics'], ['/photos/a.jpg', '/photos/[name]']]) {
    assert.ok(await refused(path, home, { routePattern }), `${path} is left to the error page`);
  }
  assert.equal(await auth.sessionWithoutDatabase({ get: () => ({ value: home }) }, new URL('https://x.test/')), null);
});

test('in the first minute of an outage, a page that fails is shown again without the database', async () => {
  // Within a minute of reading the signing key, checking a cookie needs no database, so the outage shows
  // up only when the page itself reads from it.
  await fresh();
  const guest = await signIn('guest', undefined, undefined, 'sign-in-id-2');
  outage();
  const url = new URL('https://x.test/');
  const c = {
    url, routePattern: '/', request: new Request(url),
    cookies: { get: () => ({ value: guest }), set() {}, delete() {} },
    locals: {},
  };
  const tries = [];
  const lines = [];
  const was = console.error;
  console.error = (...a) => lines.push(a.join(' '));
  try {
    const res = await onRequest(c, async () => {
      tries.push({ withoutDatabase: c.locals.withoutDatabase, r: c.locals.session.r, v: c.locals.session.v });
      if (!c.locals.withoutDatabase) throw new Error('D1_ERROR: simulated outage');
      return new Response('page');
    });
    assert.equal(await res.text(), 'page');
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
  } finally {
    console.error = was;
  }
  assert.equal(tries.length, 2);
  assert.equal(tries[0].withoutDatabase, undefined);
  assert.deepEqual(tries[1], { withoutDatabase: true, r: 'guest', v: '' });
  assert.equal(c.locals.session.i, 'sign-in-id-2');
  assert.match(lines.join('\n'), /Shown without the database/);
  // A household in that minute still reads its sign-in from the database, so it gets the error page.
  answers();
  await household();
  const home = await signIn('household', 'h-test', CODE_HASH);
  outage();
  assert.ok(await refused('/', home));
});

test('a copy that last read the signing key hours ago lets no one in without the database', async () => {
  // Sign everyone out from another copy reaches this one only when it reads the key again.
  await fresh();
  const guest = await signIn('guest');
  outage();
  at += 6 * 3600_000 + 60_000;
  assert.ok(await refused('/', guest));
});

test('with the database down, admin pages, forms, other pages and strangers still get the error page', async () => {
  await fresh();
  const host = await signIn('admin');
  const guest = await signIn('guest');
  laterOn();
  outage();
  for (const cookie of [host, guest]) {
    assert.ok(await refused('/admin/', cookie, { routePattern: '/admin' }));
    assert.ok(await refused('/admin/guest-list/', cookie, { routePattern: '/admin/guest-list' }));
    // An admin address that Astro handed to the content page route is still an admin address.
    assert.ok(await refused('/%61dmin/', cookie, { routePattern: '/[page]' }));
    assert.ok(await refused('/rsvp/', cookie, { routePattern: '/rsvp' }));
    assert.ok(await refused('/', cookie, { method: 'POST' }));
  }
  // No cookie, or one that isn't one at all, gets the sign-in form as always, and never the page.
  for (const cookie of [undefined, 'not-a-cookie']) {
    const { sent, locals } = await visit('/', cookie);
    assert.deepEqual(sent, [`/sign-in/?${auth.IN_PLACE}`]);
    assert.equal(locals.withoutDatabase, undefined);
  }
  // A made-up one, one signed with another key, and one that has run out.
  const [body] = guest.split('.');
  assert.ok(await refused('/', `${body}.${Buffer.from('x'.repeat(32)).toString('base64url')}`));
  const made = Buffer.from(JSON.stringify({ r: 'guest', v: 'abc', exp: at + 86400_000 })).toString('base64url');
  assert.ok(await refused('/', `${made}.${guest.split('.')[1]}`));
  // A guest sign-in lasts until after the event, which differs between kits, so move past this one's own end.
  at = JSON.parse(Buffer.from(body, 'base64url').toString()).exp + 60_000;
  assert.ok(await refused('/', guest), 'an ended sign-in');
});

test('a sign-in from an old password opens nothing while the database is down', async () => {
  await fresh();
  const guest = await signIn('guest');
  const host = await signIn('admin');
  laterOn();
  outage();
  globalThis.testEnv.GUEST_PASSWORD = NEW_GUEST;
  globalThis.testEnv.ADMIN_PASSWORD = NEW_ADMIN;
  assert.ok(await refused('/', guest));
  assert.ok(await refused('/', host));
});

test('without a shared password, the database being down opens nothing, since there is no shared view', async () => {
  await fresh({ GUEST_PASSWORD: undefined });
  await household();
  const home = await signIn('household', 'h-test', CODE_HASH);
  const host = await signIn('admin');
  laterOn();
  outage();
  assert.ok(await refused('/', home));
  assert.ok(await refused('/', host));
});

test('a setup mistake is never covered over by the shared details', async () => {
  await fresh();
  const guest = await signIn('guest');
  laterOn();
  d1.prepare = () => { throw new SiteSetupError('wrong database', 'This site is connected to the wrong database.'); };
  d1.batch = d1.prepare;
  assert.ok(await refused('/', guest));
});

test('a running copy that has never read the signing key lets no one in without the database', async () => {
  await fresh();
  const guest = await signIn('guest');
  outage();
  // A second copy of the module stands in for a newly started copy of the site, which holds no key yet.
  const cold = await import('../src/lib/auth.ts?a-new-copy');
  assert.equal(await cold.sessionWithoutDatabase({ get: () => ({ value: guest }) }, new URL('https://x.test/')), null);
  // The copy that read the key does let the same cookie in.
  assert.equal((await auth.sessionWithoutDatabase({ get: () => ({ value: guest }) }, new URL('https://x.test/'))).r, 'guest');
});

test('Sign everyone out holds while the database is down, in the copy that did it', async () => {
  await fresh();
  const guest = await signIn('guest');
  await auth.replaceSigningKey();
  laterOn();
  outage();
  assert.ok(await refused('/', guest));
});

test('every lock-out holds again as soon as the database answers', async () => {
  await fresh();
  await household('h-gone');
  await household('h-relinked', 'f0e1d2c3b4a5'.padEnd(64, '0'));
  const gone = await signIn('household', 'h-gone', CODE_HASH);
  const relinked = await signIn('household', 'h-relinked', 'f0e1d2c3b4a5'.padEnd(64, '0'));
  const guest = await signIn('guest');
  const host = await signIn('admin');
  await db().prepare("UPDATE households SET status = 'removed' WHERE id = 'h-gone'").run();
  await db().prepare("UPDATE households SET code_hash = ? WHERE id = 'h-relinked'").bind('9'.repeat(64)).run();
  laterOn();
  // While the database is down, the removed household and the replaced link see nothing, and the
  // shared-password guest sees only the shared details.
  outage();
  for (const cookie of [gone, relinked]) assert.ok(await refused('/', cookie));
  assert.equal((await visit('/', guest)).locals.session.r, 'guest');
  // Once it answers, the removed household and the replaced link are turned away again.
  answers();
  for (const cookie of [gone, relinked]) {
    const { sent, locals } = await visit('/', cookie);
    assert.equal(locals.session, null);
    assert.equal(locals.withoutDatabase, undefined);
    assert.deepEqual(sent, [`/sign-in/?${auth.IN_PLACE}`]);
  }
  // A changed password ends its sign-ins, and so does Sign everyone out, once the database answers.
  globalThis.testEnv.GUEST_PASSWORD = NEW_GUEST;
  assert.deepEqual((await visit('/', guest)).sent, [`/sign-in/?${auth.IN_PLACE}`]);
  globalThis.testEnv.GUEST_PASSWORD = GUEST;
  await auth.replaceSigningKey();
  assert.deepEqual((await visit('/', guest)).sent, [`/sign-in/?${auth.IN_PLACE}`]);
  assert.deepEqual((await visit('/admin/', host, { routePattern: '/admin' })).sent, [`/admin/sign-in/?${auth.IN_PLACE}`]);
});

test('the home page shown without the database holds only public events, and no reply, contact or private address', async () => {
  await fresh();
  for (const e of site.events.filter((x) => x.privateAddress)) await setSetting(`address:${e.slug}`, '77 Madeup Lane\nSampletown');
  await setSetting('contact', 'hosts@example.com');
  outage();
  const session = { r: 'guest', v: '', exp: at + 86400_000 };
  const res = await container.renderToResponse((await import('../src/pages/index.astro')).default, {
    request: new Request('https://x.test/'), locals: { session, withoutDatabase: true }, params: {},
  });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /you’re seeing only the details every guest can see/);
  assert.doesNotMatch(html, /Madeup Lane|hosts@example\.com/);
  assert.doesNotMatch(html, /href="\/rsvp\/"/, 'no reply is offered, since saving one needs the database');
  assert.doesNotMatch(html, /Replies are closed/);
  // A host's own title may hold & or quote marks, which the page writes as &amp; and the like.
  const shown = html.replace(/&(amp|lt|gt|quot|#39|#x27);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#x27': "'" })[k]);
  const publicTitles = site.events.filter((e) => e.public).map((e) => e.title);
  for (const title of publicTitles) assert.ok(shown.includes(title), `${title} is shown`);
  for (const e of site.events.filter((x) => !x.public && !publicTitles.some((t) => t.includes(x.title)) && !site.siteName.includes(x.title))) {
    assert.ok(!shown.includes(e.title), `${e.title} is invite-only, so it isn't shown`);
  }
});

test('the error page tells a guest where else to find the time and place', async () => {
  const page = (await import('../src/pages/500.astro')).default;
  const was = console.error;
  console.error = () => {};
  try {
    const res = await container.renderToResponse(page, { request: new Request('https://x.test/'), props: { error: new Error('D1_ERROR: simulated outage') } });
    assert.match(await res.text(), /If you need the time or place of an event now, please look in the invitation or message the hosts sent you\./);
  } finally {
    console.error = was;
  }
});

test('Sign out still works while the database is down, and clears the cookie', async () => {
  await fresh();
  const guest = await signIn('guest');
  laterOn();
  outage();
  const { sent, locals } = await visit('/sign-out/', guest, { routePattern: '/sign-out', method: 'POST' });
  assert.deepEqual(sent, [undefined]);
  assert.equal(locals.session, null);
  const { POST } = await import('../src/pages/sign-out.ts');
  const cleared = [];
  const res = await POST({ cookies: { delete: (name) => cleared.push(name), set() {} }, url: new URL('https://x.test/sign-out/') });
  assert.equal(res.status, 302);
  // The notes a reply left go with the sign-in (shared-device-replies.test.mjs).
  assert.deepEqual(cleared, ['__Host-site', '__Host-saved', '__Host-sent', '__Host-replied']);
});

// Guards for the sign-in doors: the caps on wrong tries hold under a burst of tries sent at once,
// a refused try writes nothing, a cap across everyone stops guessing from many addresses while a
// browser or network that has signed in before skips it (a guest new to the site may still wait up to
// ten minutes while strangers keep it full), changing a password starts a fresh count, and forms from
// other websites are refused by the same rule Astro uses. Each one fails if the problem it guards
// against comes back.
import { test } from 'node:test';
import { holdClock } from './support/clock.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';
import { SAMPLE_SKIP } from './support/sample-shape.mjs';
import { isForbiddenCrossOriginRequest } from '../node_modules/astro/dist/core/app/origin-check.js';
import { ADMIN, GUEST, NEW_ADMIN, NEW_GUEST } from './support/passwords.mjs';

const { ensureSchema } = await import('../src/lib/db.ts');
const auth = await import('../src/lib/auth.ts');
const { guestPassword, adminPassword } = await import('../src/lib/env.ts');
const { onRequest } = await import('../src/middleware.ts');
const { POST: signOut } = await import('../src/pages/sign-out.ts');

// The caps count by ten-minute block and by day, so the clock holds still through every test here (support/clock.mjs).
holdClock();


async function site(env = {}) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN, ...env };
  await ensureSchema();
}

const post = (ip, cookie) => new Request('https://x.test/', { method: 'POST', headers: { 'cf-connecting-ip': ip, ...(cookie ? { cookie: `__Host-site=${cookie}` } : {}) } });

/** What the guest door does with one try, in the same order as src/pages/sign-in.astro. */
async function guestDoor(ip, typed, cookie) {
  const req = post(ip, cookie);
  const attempt = await auth.guestTry(req);
  if (!attempt.allowed) return 'limited';
  if (await auth.passwordMatches(typed, guestPassword(), 'guest')) {
    await attempt.giveBack();
    // As src/pages/sign-in.astro: the right password still waits for a place among the day's sign-ins.
    return (await auth.guestSignedIn(req, attempt)) ? 'in' : 'limited';
  }
  await attempt.wrongPassword?.();
  return 'wrong';
}

/** What the admin door does with one try, in the same order as src/pages/admin/sign-in.astro. */
async function adminDoor(ip, typed, cookie) {
  const req = post(ip, cookie);
  const attempt = await auth.adminTry(req);
  if (!attempt.allowed) return 'limited';
  if (await auth.passwordMatches(typed, adminPassword(), 'admin')) {
    await attempt.giveBack();
    await auth.adminSignedIn(req);
    return 'in';
  }
  return 'wrong';
}

const tally = (results) => results.reduce((t, r) => ({ ...t, [r]: (t[r] ?? 0) + 1 }), {});

test('many wrong guest passwords sent at once still stop at the cap', async () => {
  await site();
  const results = await Promise.all(Array.from({ length: 200 }, () => guestDoor('192.0.2.10', 'wrong guess')));
  assert.equal(tally(results).wrong, auth.GUEST_PER_VISITOR);
  assert.equal(await guestDoor('192.0.2.10', GUEST), 'limited');
});

test('many wrong admin passwords sent at once still stop at the cap', async () => {
  await site();
  const results = await Promise.all(Array.from({ length: 100 }, () => adminDoor('192.0.2.11', 'wrong guess')));
  assert.equal(tally(results).wrong, auth.ADMIN_PER_VISITOR);
});

test('a right password gives its try back, so only wrong tries use up the day', async () => {
  await site();
  // A personal link (or a saved reply) gives its try back the same way.
  const take = () => auth.takeTry([{ bucket: 'link:test', perDay: 3 }]);
  await take();
  await take();
  for (let i = 0; i < 5; i++) await (await take()).giveBack();
  assert.equal((await take()).allowed, true);
  assert.equal((await take()).allowed, false);

  for (let i = 0; i < auth.ADMIN_PER_VISITOR - 1; i++) assert.equal(await adminDoor('192.0.2.13', 'nope'), 'wrong');
  for (let i = 0; i < 3; i++) assert.equal(await adminDoor('192.0.2.13', ADMIN), 'in');
  assert.equal(await adminDoor('192.0.2.13', 'nope'), 'wrong');
  assert.equal(await adminDoor('192.0.2.13', 'nope'), 'limited');
});

test('right sign-ins from a shared network give it more room for typos', async () => {
  await site();
  for (let i = 0; i < 10; i++) assert.equal(await guestDoor('192.0.2.14', GUEST), 'in');
  const results = [];
  for (let i = 0; i < 80; i++) results.push(await guestDoor('192.0.2.14', 'typo'));
  assert.ok(tally(results).wrong > auth.GUEST_PER_VISITOR);
  assert.ok(tally(results).limited > 0);
});

/** Rows the database has written since it opened, so a test can see that a step wrote nothing. */
const writes = () => globalThis.testEnv.DB.sqlite.prepare('SELECT total_changes() AS n').get().n;

/** Runs `fn` with the clock moved on by `minutes`. */
async function later(minutes, fn) {
  const real = Date.now;
  const at = real() + minutes * 60_000;
  Date.now = () => at;
  try { return await fn(); } finally { Date.now = real; }
}

test('a refused try writes nothing to the database, and isn’t given back', async () => {
  await site();
  for (let i = 0; i < auth.GUEST_PER_VISITOR; i++) assert.equal(await guestDoor('192.0.2.30', 'guess'), 'wrong');
  for (let i = 0; i < auth.ADMIN_PER_VISITOR; i++) assert.equal(await adminDoor('192.0.2.30', 'nope'), 'wrong');
  const link = () => auth.takeTry([{ bucket: 'link:test', perDay: 2 }]);
  await link();
  await link();
  const before = writes();
  for (let i = 0; i < 50; i++) {
    assert.equal(await guestDoor('192.0.2.30', GUEST), 'limited');
    assert.equal(await adminDoor('192.0.2.30', ADMIN), 'limited');
    const refused = await link();
    assert.equal(refused.allowed, false);
    await refused.giveBack();
  }
  assert.equal(writes(), before);
});

test('wrong guest passwords from many addresses stop at a cap across everyone that lifts within minutes', async () => {
  await site();
  let wrong = 0;
  for (let n = 0; wrong < auth.GUEST_ALL_PER_WINDOW + 10; n++) {
    const results = await Promise.all(Array.from({ length: auth.GUEST_PER_VISITOR }, () => guestDoor(`198.51.100.${n}`, 'guess')));
    const t = tally(results);
    if (!t.wrong) break;
    wrong += t.wrong;
  }
  assert.equal(wrong, auth.GUEST_ALL_PER_WINDOW);
  const refused = await auth.guestTry(post('203.0.113.1'));
  assert.deepEqual(refused.refused, { siteWide: true, soon: true });
  assert.equal(await guestDoor('203.0.113.1', GUEST), 'limited');

  // Personal links have their own count.
  const link = await auth.takeTry([{ bucket: await auth.clientBucket(post('203.0.113.1'), 'link'), perDay: 60 }]);
  assert.equal(link.allowed, true);

  // Ten minutes on, the cap across everyone starts again, and the right password works.
  assert.equal(await later(10, () => guestDoor('203.0.113.1', GUEST)), 'in');
  // A new guest password starts a fresh count at once too.
  globalThis.testEnv.GUEST_PASSWORD = NEW_GUEST;
  assert.equal(await guestDoor('203.0.113.2', NEW_GUEST), 'in');
});

test('strangers using up the cap across everyone can’t lock out a network that has already signed in', async () => {
  await site();
  // Someone at the venue signs in with the right password first.
  assert.equal(await guestDoor('192.0.2.40', GUEST), 'in');
  // Then strangers flood the door from many addresses while more guests at the venue sign in.
  const flood = Array.from({ length: 30 }, (_, n) => Array.from({ length: auth.GUEST_PER_VISITOR }, () => guestDoor(`198.51.100.${n}`, 'guess'))).flat();
  const venue = Array.from({ length: 12 }, (_, i) => guestDoor('192.0.2.40', i % 3 ? GUEST : 'typo'));
  const [strangers, guests] = await Promise.all([Promise.all(flood), Promise.all(venue)]);
  assert.equal(tally(strangers).wrong, auth.GUEST_ALL_PER_WINDOW);
  assert.equal(tally(guests).in, 8);
  assert.equal(tally(guests).limited, undefined);
  assert.equal(await guestDoor('192.0.2.40', GUEST), 'in');
  // A network with no sign-in today still waits for the next ten minutes.
  assert.equal(await guestDoor('203.0.113.3', GUEST), 'limited');
});

test('the demo counts no tries, so strangers can’t lock its published passwords or fill its database', { skip: SAMPLE_SKIP }, async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'true' };
  await ensureSchema();
  const writes = () => globalThis.testEnv.DB.sqlite.prepare('SELECT total_changes() AS n').get().n;
  const before = writes();
  for (let n = 0; n < 25; n++) {
    await Promise.all(Array.from({ length: auth.ADMIN_PER_VISITOR }, () => adminDoor(`198.51.100.${n}`, 'nope')));
    await Promise.all(Array.from({ length: auth.GUEST_PER_VISITOR }, () => guestDoor(`198.51.100.${n}`, 'guess')));
  }
  assert.equal(writes(), before, 'wrong tries on the demo write nothing');
  assert.equal(await adminDoor('203.0.113.4', 'demo-admin-password'), 'in');
  assert.equal(await guestDoor('203.0.113.4', 'welcome'), 'in');
  // Not even the visitor who sent all those wrong tries is held up.
  assert.equal(await adminDoor('198.51.100.1', 'demo-admin-password'), 'in');
  assert.equal(await guestDoor('198.51.100.1', 'welcome'), 'in');
  // The admin door shows the shared message rather than wording of its own.
  const page = readFileSync(new URL('../src/pages/admin/sign-in.astro', import.meta.url), 'utf8');
  assert.match(page, /message = tooManyTries\('admin', attempt\)/);
});

/** A sign-in cookie made the way the site makes one. */
async function cookieFor(role, household) {
  let value;
  await auth.startSession({ set: (_, v) => { value = v; } }, new URL('https://x.test/'), role, household);
  return value;
}

test('replies with the shared password stop at caps per sign-in and across everyone, and the one across everyone lifts within minutes', async () => {
  await site();
  // One sign-in sends replies from many addresses: its own cap stops it.
  const one = await cookieFor('guest');
  const fromOne = await Promise.all(Array.from({ length: 40 }, async (_, n) => (await auth.openReplyTry(post(`198.51.100.${n}`, one))).allowed));
  assert.equal(fromOne.filter(Boolean).length, auth.OPEN_REPLIES_PER_SIGN_IN);

  // Many sign-ins from many addresses stop at the cap across everyone.
  let saved = auth.OPEN_REPLIES_PER_SIGN_IN;
  for (let n = 0; n < 30; n++) {
    const c = await cookieFor('guest');
    const results = await Promise.all(Array.from({ length: 5 }, async () => (await auth.openReplyTry(post(`203.0.113.${n}`, c))).allowed));
    saved += results.filter(Boolean).length;
  }
  assert.equal(saved, auth.OPEN_REPLIES_ALL_PER_WINDOW);
  const real = await cookieFor('guest');
  const refused = await auth.openReplyTry(post('192.0.2.150', real));
  assert.deepEqual(refused.refused, { siteWide: true, soon: true });
  // Ten minutes on, a real guest's reply goes through again.
  assert.equal((await later(10, () => auth.openReplyTry(post('192.0.2.150', real)))).allowed, true);
});

test('IPv6 visitors are counted by their own /64 network', async () => {
  await site();
  assert.equal(auth.ipNetwork('2001:db8:abcd:1::1', 64), auth.ipNetwork('2001:db8:abcd:1:ffff:1:2:3', 64));
  assert.notEqual(auth.ipNetwork('2001:db8:abcd:1::1', 64), auth.ipNetwork('2001:db8:abcd:2::1', 64));
  assert.equal(auth.ipNetwork('2001:db8:abcd:1::1'), auth.ipNetwork('2001:db8:abcd:ffff:1:2:3:4'));
  assert.equal(auth.ipNetwork('::ffff:192.0.2.1'), '192.0.2.1');
  for (let i = 0; i < auth.GUEST_PER_VISITOR; i++) assert.equal(await guestDoor('2001:db8:abcd:1::1', 'guess'), 'wrong');
  assert.equal(await guestDoor('2001:db8:abcd:1:ff00::1', 'guess'), 'limited');
  // Another /48 has its own count. The rest of this /48 has used up what a /48 may add to the cap across everyone.
  assert.equal(await guestDoor('2001:db8:abce:2::1', 'guess'), 'wrong');
  assert.equal(await guestDoor('2001:db8:abcd:2::1', 'guess'), 'limited');
});

test('changing ADMIN_PASSWORD lifts the per-visitor lock', async () => {
  await site();
  for (let i = 0; i < auth.ADMIN_PER_VISITOR; i++) await adminDoor('192.0.2.20', 'nope');
  assert.equal(await adminDoor('192.0.2.20', ADMIN), 'limited');
  globalThis.testEnv.ADMIN_PASSWORD = NEW_ADMIN;
  assert.equal(await adminDoor('192.0.2.20', NEW_ADMIN), 'in');
});

test('strangers using up the admin cap across everyone hold the hosts up for minutes, not the day, and never a host who signed in before', async () => {
  await site();
  // The host signs in at home the day before.
  assert.equal(await adminDoor('192.0.2.60', ADMIN), 'in');
  const hostCookie = await cookieFor('admin');
  // A burst from many addresses fills the cap across everyone.
  const burst = Array.from({ length: 40 }, (_, n) => Array.from({ length: auth.ADMIN_PER_VISITOR }, () => adminDoor(`198.51.100.${n}`, 'nope'))).flat();
  assert.equal(tally(await Promise.all(burst)).wrong, auth.ADMIN_ALL_PER_WINDOW);
  // A refused try under the burst wrote nothing past the cap.
  const shared = globalThis.testEnv.DB.sqlite.prepare("SELECT MAX(count) AS n FROM attempts WHERE bucket LIKE 'admin-pw:all:%'").get().n;
  assert.equal(shared, auth.ADMIN_ALL_PER_WINDOW);

  // A fresh network waits.
  assert.equal(await adminDoor('203.0.113.20', ADMIN), 'limited');
  // The host's home network, the next day, and the host's browser elsewhere, both get in.
  assert.equal(await later(24 * 60, () => adminDoor('192.0.2.60', ADMIN)), 'in');
  assert.equal(await adminDoor('203.0.113.21', ADMIN, hostCookie), 'in');
  // A guest's cookie doesn't count for the admin door.
  assert.equal(await adminDoor('203.0.113.22', ADMIN, await cookieFor('guest')), 'limited');
  // Ten minutes after the burst, anyone with the password gets in again.
  assert.equal(await later(10, () => adminDoor('203.0.113.20', ADMIN)), 'in');
});

test('a browser that signed in before skips the guest cap across everyone', async () => {
  await site();
  const back = await cookieFor('guest');
  let wrong = 0;
  for (let n = 0; wrong < auth.GUEST_ALL_PER_WINDOW; n++) wrong += tally(await Promise.all(Array.from({ length: auth.GUEST_PER_VISITOR }, () => guestDoor(`198.51.100.${n}`, 'guess')))).wrong ?? 0;
  assert.equal(await guestDoor('203.0.113.30', GUEST), 'limited');
  assert.equal(await guestDoor('203.0.113.30', GUEST, back), 'in');
  // A cookie this site didn't make doesn't count.
  assert.equal(await guestDoor('203.0.113.31', GUEST, `${back.split('.')[0]}.AAAA`), 'limited');
});

test('phones’ curly apostrophes match a straight one in the guest password', () => {
  assert.equal(auth.normalizePassword('Rosie’s garden walk'), auth.normalizePassword("rosie's garden walk"));
  assert.equal(auth.normalizePassword('Rosie‘s gardenʼs walk'), "rosie'sgarden'swalk");
});

// A guest who heard the password said aloud types spaces where the card shows hyphens.
test('spaces, hyphens and dashes in the guest password all count as the same', async () => {
  for (const typed of ['velvet otter lantern', 'Velvet–Otter–Lantern', 'velvetotterlantern', 'velvet - otter lantern']) {
    assert.equal(await auth.passwordMatches(typed, 'velvet-otter-lantern', 'guest'), true, typed);
  }
  assert.equal(await auth.passwordMatches('velvet otter', 'velvet-otter-lantern', 'guest'), false);
  // The admin password still has to match exactly.
  assert.equal(await auth.passwordMatches('velvet otter lantern', 'velvet-otter-lantern', 'admin'), false);
});

// A stand-in for the request context Astro hands the middleware.
function ctx(path, { method = 'GET', headers = {}, cookie, routePattern = path } = {}) {
  const url = new URL(`https://x.test${path}`);
  return {
    url,
    routePattern,
    request: new Request(url, { method, headers }),
    cookies: { get: (name) => (cookie && name === '__Host-site' ? { value: cookie } : undefined), set() {}, delete() {} },
    locals: {},
    redirect: (to, status = 302) => new Response(null, { status, headers: { Location: to } }),
  };
}
const ok = async () => new Response('page');

test('the site agrees with Astro on which forms come from another website', async () => {
  const form = { 'content-type': 'application/x-www-form-urlencoded' };
  const cases = [
    {}, { origin: 'https://x.test' }, { origin: 'https://evil.example' }, { origin: 'null' },
    { 'sec-fetch-site': 'same-origin', origin: 'null' }, { 'sec-fetch-site': 'same-origin', origin: 'https://x.test' },
    { 'sec-fetch-site': 'none' }, { 'sec-fetch-site': 'same-site', origin: 'https://other.x.test' },
    { 'sec-fetch-site': 'cross-site', origin: 'null' }, { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
  ];
  const url = new URL('https://x.test/sign-in/');
  for (const h of cases) {
    const req = new Request(url, { method: 'POST', headers: { ...form, ...h } });
    assert.equal(auth.isForeignPost(req, url), isForbiddenCrossOriginRequest(req, url, false), JSON.stringify(h));
  }
});

// Astro answers a cross-site form itself, before the middleware runs, so the middleware's own refusal and its
// headers are for every other body, like JSON. Both must stay on, or one kind of request from another site
// would reach the pages.
test('a form from another website gets Astro’s refusal, and any other body from there gets the site’s, with its headers', async () => {
  await site();
  const { default: astroConfig } = await import('../astro.config.mjs');
  assert.equal(astroConfig.security?.checkOrigin, true);
  const url = new URL('https://x.test/sign-in/');
  const cross = { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' };
  const form = new Request(url, { method: 'POST', headers: { ...cross, 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(isForbiddenCrossOriginRequest(form, url, false), true);
  const json = new Request(url, { method: 'POST', headers: { ...cross, 'content-type': 'application/json' } });
  assert.equal(isForbiddenCrossOriginRequest(json, url, false), false, 'Astro lets JSON through, so the middleware has to refuse it');
  const res = await onRequest(ctx('/sign-in/', { method: 'POST', headers: { ...cross, 'content-type': 'application/json' } }), ok);
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(res.headers.get('X-Frame-Options'), 'DENY');
  assert.match(res.headers.get('Content-Security-Policy') ?? '', /frame-ancestors 'none'/);
});

test('a same-site form with a real Origin goes through, and one from another website is refused', async () => {
  await site();
  const same = await onRequest(ctx('/sign-in/', { method: 'POST', headers: { origin: 'https://x.test' } }), ok);
  assert.notEqual(same.status, 403);
  const cross = await onRequest(ctx('/sign-in/', { method: 'POST', headers: { origin: 'https://evil.example' } }), ok);
  assert.equal(cross.status, 403);
});

test('pages send a same-origin referrer rule and are never cached, while photos are kept privately once signed in', async () => {
  await site();
  const page = await onRequest(ctx('/'), ok);
  assert.equal(page.headers.get('Referrer-Policy'), 'same-origin');
  assert.equal(page.headers.get('Cache-Control'), 'no-store');

  // Without a sign-in, a photo address answers with the sign-in form, which must not be kept.
  assert.equal((await onRequest(ctx('/photos/a.jpg'), ok)).headers.get('Cache-Control'), 'no-store');

  let cookie;
  await auth.startSession({ set: (_, value) => { cookie = value; } }, new URL('https://x.test/'), 'guest');
  const photo = await onRequest(ctx('/photos/a.jpg', { cookie }), ok);
  assert.equal(photo.headers.get('Cache-Control'), 'private, max-age=3600');
  assert.equal((await onRequest(ctx('/', { cookie }), ok)).headers.get('Cache-Control'), 'no-store');
  assert.equal((await onRequest(ctx('/photos/missing.jpg', { cookie }), async () => new Response('Not found', { status: 404 }))).headers.get('Cache-Control'), 'no-store');
});

test('signing out clears the photos this browser kept, and leaves a note for the door', async () => {
  const set = [];
  const res = await signOut({ cookies: { delete() {}, set: (name, value, o) => set.push({ name, value, o }) }, url: new URL('https://x.test/sign-out/') });
  assert.equal(res.headers.get('Clear-Site-Data'), '"cache"');
  assert.equal(res.headers.get('Location'), '/');
  assert.deepEqual(set.map((c) => [c.name, c.o.maxAge]), [['__Host-signed-out', 60]]);
});

test('a sample password pasted with a phone’s dashes is still treated as not set', async () => {
  // The en dash, em dash, non-breaking hyphen and minus sign a phone or notes app puts in place of a typed hyphen.
  for (const pasted of ['pick–a–guest–password', 'Pick—A—Guest—Password', 'pick‑a−guest‐password']) {
    await site({ GUEST_PASSWORD: pasted });
    assert.equal(guestPassword(), undefined, pasted);
  }
  await site({ ADMIN_PASSWORD: 'pick–a–long–admin–password' });
  assert.equal(adminPassword(), undefined);
  // A password of the host's own with the same dashes is kept as it is.
  const dashed = NEW_GUEST.replaceAll(' ', '–');
  await site({ GUEST_PASSWORD: dashed });
  assert.equal(guestPassword(), dashed);
});

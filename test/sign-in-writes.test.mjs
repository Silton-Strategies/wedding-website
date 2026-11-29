// Guards for what the doors write and who they let past: a loop of right guest passwords stops
// writing at a daily cap, and a browser already signed in writes nothing at all; a personal link
// opened again writes nothing after its first open; a host's device mark lets the host in however
// full strangers have made the admin caps; removed shared-password replies and a new guest password
// give replies room back; a household's link earns no room at the guest password; the middleware's
// own answers are never kept by a browser; and error logs on Cloudflare leave out what a guest sent.
// Each one fails if the problem it guards against comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import { holdClock } from './support/clock.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, removeOpenReplies } = await import('../src/lib/admin.ts');
const auth = await import('../src/lib/auth.ts');
const { GUEST_UNTIL } = await import('../src/lib/config.ts');
const { guestPassword, adminPassword } = await import('../src/lib/env.ts');
const { onRequest } = await import('../src/middleware.ts');
const log = await import('../src/lib/log.ts');
const page = async (name) => (await import(`../src/pages/${name}.astro`)).default;

// The caps count by ten-minute block and by day, so the clock holds still through every test here (support/clock.mjs).
holdClock();
const container = await experimental_AstroContainer.create();

// Throwaway passwords made up for these tests.
const GUEST = 'paper lantern garden';
const ADMIN = 'throwaway-admin-password-one';
const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN };
  await ensureSchema();
}
const sqlite = () => globalThis.testEnv.DB.sqlite;
/** Rows the database has written since it opened. */
const writes = () => sqlite().prepare('SELECT total_changes() AS n').get().n;
const tally = (results) => results.reduce((t, r) => ({ ...t, [r]: (t[r] ?? 0) + 1 }), {});

/** Renders a door as the browser would reach it at its own address. */
async function render(name, { path, form, cookie, ip = '192.0.2.1', session = null }) {
  const res = await container.renderToResponse(await page(name), {
    request: new Request(`https://x.test${path}`, {
      method: 'POST', body: new URLSearchParams(form),
      headers: { 'cf-connecting-ip': ip, 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) },
    }),
    locals: { session, returnTo: '/' },
    params: name === 'invitation/[code]' ? { code: 'open' } : undefined,
  });
  const set = [...(Reflect.get(res, Symbol.for('astro.cookies'))?.headers() ?? [])];
  return { status: res.status, set };
}
const cookieValue = (set, name) => set.map((c) => c.split(';')[0]).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const payload = (cookie) => JSON.parse(Buffer.from(cookie.split('.')[0], 'base64url').toString());

const post = (ip, cookie) => new Request('https://x.test/', { method: 'POST', headers: { 'cf-connecting-ip': ip, ...(cookie ? { cookie } : {}) } });

/** What the guest door does with one try, in the same order as src/pages/sign-in.astro. */
async function guestDoor(ip, typed, cookie) {
  const req = post(ip, cookie);
  const attempt = await auth.guestTry(req);
  if (!attempt.allowed) return 'limited';
  if (await auth.passwordMatches(typed, guestPassword(), 'guest')) {
    await attempt.giveBack();
    // As src/pages/sign-in.astro: the right password still waits for a place among the day's sign-ins.
    return (await auth.guestSignedIn(req)) ? 'in' : 'limited';
  }
  await attempt.wrongPassword?.();
  return 'wrong';
}

/** What the admin door does with one try, in the same order as src/pages/admin/sign-in.astro. */
async function adminDoor(ip, typed, cookie) {
  const attempt = await auth.adminTry(post(ip, cookie));
  if (!attempt.allowed) return 'limited';
  if (await auth.passwordMatches(typed, adminPassword(), 'admin')) {
    await attempt.giveBack();
    return 'in';
  }
  return 'wrong';
}

async function cookieFor(role, household, codeHash) {
  let value;
  await auth.startSession({ set: (_, v) => { value = v; } }, new URL('https://x.test/'), role, household, codeHash);
  return value;
}

test('a loop of right guest passwords stops writing at the day’s cap, and a browser already signed in writes nothing', async () => {
  await site();
  const signIn = (ip, cookie, session) => render('sign-in', { path: '/sign-in/', form: { password: GUEST, to: '/' }, ip, cookie, session });
  // Each IPv6 /64 is one visitor with the visitor's cap. An IPv4 address counts as a shared network, whose
  // larger cap has its own tests (shared-ipv4-sign-ins.test.mjs).
  for (let i = 0; i < auth.GUEST_SIGN_INS_PER_VISITOR_DAY; i++) assert.equal((await signIn('2001:db8:200:1::1')).status, 302);
  const before = writes();
  for (let i = 0; i < 50; i++) assert.equal((await signIn('2001:db8:200:1::1')).status, 429);
  assert.equal(writes(), before, 'sign-ins past the cap write nothing');

  // Another connection is its own count, and a browser that is signed in skips the count altogether.
  const first = await signIn('2001:db8:201:1::1');
  assert.equal(first.status, 302);
  const held = cookieValue(first.set, '__Host-site');
  const session = payload(held);
  const quiet = writes();
  for (let i = 0; i < 50; i++) {
    const again = await signIn('2001:db8:201:1::1', `__Host-site=${held}`, session);
    assert.equal(again.status, 302);
    assert.equal(payload(cookieValue(again.set, '__Host-site')).i, session.i, 'signing in again keeps the same sign-in');
  }
  // A wrong password from a signed-in browser is turned down, and counted nowhere either.
  assert.equal((await render('sign-in', { path: '/sign-in/', form: { password: 'nope', to: '/' }, ip: '2001:db8:201:1::1', cookie: `__Host-site=${held}`, session })).status, 401);
  assert.equal(writes(), quiet, 'a signed-in browser writes nothing');
  // The capped connection's own signed-in browsers still get through.
  assert.equal((await signIn('2001:db8:200:1::1', `__Host-site=${held}`, session)).status, 302);
});

test('fresh sign-ins from one IPv6 /48 slow to a few every ten minutes after the /48’s day, however many /64s they use', async () => {
  await site();
  const results = [];
  for (let n = 0; n < auth.GUEST_SIGN_INS_PER_NETWORK_DAY + 20; n++) results.push(await guestDoor(`2001:db8:5100:${n.toString(16)}::1`, GUEST));
  assert.equal(tally(results).in, auth.GUEST_SIGN_INS_PER_NETWORK_DAY + auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);
  assert.equal(await guestDoor('2001:db8:5101:1::1', GUEST), 'in', 'another /48 has its own count');
  assert.ok(auth.GUEST_SIGN_INS_PER_VISITOR_DAY < auth.GUEST_SIGN_INS_PER_NETWORK_DAY);
});

test('opening a personal link again writes nothing after its first open, and keeps the first open’s time', async () => {
  await site();
  await importGuests([header, ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const code = 'test-code-made-up-again';
  await db().prepare('UPDATE households SET code_hash = ?, opened_at = NULL WHERE id = ?').bind(await auth.sha256(`link:${code}`), 'H1').run();
  const tap = () => render('invitation/[code]', { path: '/invitation/open/', form: { code }, ip: '192.0.2.210' });
  assert.equal((await tap()).status, 302);
  const opened = sqlite().prepare("SELECT opened_at FROM households WHERE id = 'H1'").get().opened_at;
  assert.ok(opened);
  const before = writes();
  for (let i = 0; i < 20; i++) assert.equal((await tap()).status, 302);
  assert.equal(writes(), before);
  assert.equal(sqlite().prepare("SELECT opened_at FROM households WHERE id = 'H1'").get().opened_at, opened);
});

test('a host’s device mark lets the host in however full strangers have made the admin caps, and nothing else', async () => {
  await site();
  const venue = '192.0.2.220';
  const signIn = await render('admin/sign-in', { path: '/admin/sign-in/', form: { password: ADMIN, to: '/admin/' }, ip: '203.0.113.220' });
  assert.equal(signIn.status, 302);
  const raw = signIn.set.find((c) => c.startsWith('__Host-host-device='));
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /Secure/i);
  const mark = `__Host-host-device=${cookieValue(signIn.set, '__Host-host-device')}`;
  const lasts = Number(cookieValue(signIn.set, '__Host-host-device').split('.')[1]);
  assert.ok(lasts >= GUEST_UNTIL && lasts >= Date.now() + 29 * 86400_000, 'the mark lasts until after the events');
  assert.equal(payload(cookieValue(signIn.set, '__Host-site')).r, 'admin');

  // Someone on the venue's network uses up its count, and strangers fill the cap across everyone.
  for (let i = 0; i < auth.ADMIN_PER_VISITOR; i++) assert.equal(await adminDoor(venue, 'nope'), 'wrong');
  const flood = Array.from({ length: 10 }, (_, n) => Array.from({ length: auth.ADMIN_PER_VISITOR }, () => adminDoor(`198.51.100.${n}`, 'nope'))).flat();
  assert.equal(tally(await Promise.all(flood)).wrong, auth.ADMIN_ALL_PER_WINDOW - auth.ADMIN_PER_VISITOR);
  assert.equal(await adminDoor(venue, ADMIN), 'limited');
  assert.equal(await adminDoor('203.0.113.221', ADMIN), 'limited');
  // The host's browser gets in from either.
  assert.equal(await adminDoor(venue, ADMIN, mark), 'in');
  assert.equal(await adminDoor('203.0.113.221', ADMIN, mark), 'in');

  // A mark still has caps of its own, so a stolen one can't guess without end.
  for (let i = 0; i < auth.ADMIN_PER_VISITOR; i++) assert.equal(await adminDoor('203.0.113.222', 'nope', mark), 'wrong');
  assert.equal(await adminDoor('203.0.113.222', ADMIN, mark), 'limited');

  // A made-up mark, or one from before ADMIN_PASSWORD changed, counts for nothing.
  const [id, exp] = cookieValue(signIn.set, '__Host-host-device').split('.');
  assert.equal(await adminDoor(venue, ADMIN, `__Host-host-device=${id}.${exp}.AAAAAAAA`), 'limited');
  globalThis.testEnv.ADMIN_PASSWORD = 'throwaway-admin-password-two';
  assert.equal(await auth.adminTry(post('203.0.113.223', mark)).then((t) => t.allowed), true, 'a new password starts fresh counts');
  for (let i = 0; i < auth.ADMIN_PER_VISITOR; i++) await adminDoor('203.0.113.224', 'nope', mark);
  assert.equal(await adminDoor('203.0.113.224', 'throwaway-admin-password-two', mark), 'limited', 'the old mark is only an ordinary visitor now');
});

test('removing shared-password replies gives their places back, and a new guest password starts the counts fresh', async () => {
  await site();
  const all = await auth.resolveBucket('open-rsvp:all');
  const day = new Date(Date.now()).toISOString().slice(0, 10);
  sqlite().prepare('INSERT INTO attempts (bucket, day, count) VALUES (?, ?, ?)').run(all, day, auth.OPEN_REPLIES_ALL_PER_DAY);
  const guest = `__Host-site=${await cookieFor('guest')}`;
  const refused = await auth.openReplyTry(post('192.0.2.230', guest));
  assert.deepEqual(refused.refused, { siteWide: true, soon: false });

  // Junk replies sent today, and one from yesterday that already counts for nothing.
  const ids = [];
  for (let i = 0; i < 6; i++) {
    ids.push(`junk-${i}`);
    sqlite().prepare("INSERT INTO open_replies (id, name, attending, created_at) VALUES (?, 'Junk', 1, datetime('now'))").run(`junk-${i}`);
  }
  sqlite().prepare("INSERT INTO open_replies (id, name, attending, created_at) VALUES ('old', 'Junk', 1, datetime('now', '-1 day'))").run();
  assert.equal(await removeOpenReplies('2000-01-01 00:00:00', [...ids, 'old']), 7);
  assert.equal(sqlite().prepare('SELECT count FROM attempts WHERE bucket = ? AND day = ?').get(all, day).count, auth.OPEN_REPLIES_ALL_PER_DAY - 6);
  assert.equal((await auth.openReplyTry(post('192.0.2.230', guest))).allowed, true);

  // Full again, and the hosts change the guest password instead.
  sqlite().prepare('UPDATE attempts SET count = ? WHERE bucket = ? AND day = ?').run(auth.OPEN_REPLIES_ALL_PER_DAY, all, day);
  assert.equal((await auth.openReplyTry(post('192.0.2.231', guest))).allowed, false);
  globalThis.testEnv.GUEST_PASSWORD = 'copper kettle meadow';
  assert.equal((await auth.openReplyTry(post('192.0.2.231', `__Host-site=${await cookieFor('guest')}`))).allowed, true);
});

test('a household’s link earns no room past the guest cap across everyone, while a shared-password sign-in does', async () => {
  await site();
  await importGuests([header, ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const hash = await auth.sha256('link:h1-made-up');
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(hash, 'H1').run();
  const household = `__Host-site=${await cookieFor('household', 'H1', hash)}`;
  const guest = `__Host-site=${await cookieFor('guest')}`;
  let wrong = 0;
  for (let n = 0; wrong < auth.GUEST_ALL_PER_WINDOW; n++) wrong += tally(await Promise.all(Array.from({ length: auth.GUEST_PER_VISITOR }, () => guestDoor(`198.51.100.${n}`, 'guess')))).wrong ?? 0;
  assert.equal(await guestDoor('203.0.113.240', 'guess', household), 'limited');
  assert.equal(await guestDoor('203.0.113.241', GUEST, guest), 'in');
});

test('the middleware’s own redirects and refusals are never kept by a browser', async () => {
  await site();
  const ctx = (href, { method = 'GET', headers = {} } = {}) => {
    const url = new URL(href);
    return {
      url, routePattern: url.pathname, request: new Request(url, { method, headers }),
      cookies: { get() {}, set() {}, delete() {} }, locals: {},
      redirect: () => { throw new Error('the middleware makes its own redirects'); },
    };
  };
  const next = async () => new Response('page');
  const www = await onRequest(ctx('https://www.x.test/rsvp/?a=1', { method: 'POST' }), next);
  assert.equal(www.status, 308);
  assert.equal(www.headers.get('Location'), 'https://x.test/rsvp/?a=1');
  const old = await onRequest(ctx('https://x.test/sign-in/'), next);
  assert.equal(old.status, 302);
  const cross = await onRequest(ctx('https://x.test/rsvp/', { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' } }), next);
  assert.equal(cross.status, 403);
  for (const res of [www, old, cross]) {
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.ok(res.headers.get('Strict-Transport-Security'));
    assert.ok(res.headers.get('Content-Security-Policy'));
  }
});

test('on Cloudflare, Astro’s own error lines leave out emails, long codes and personal links’ codes', async () => {
  const astroConfig = readFileSync(new URL('../astro.config.mjs', import.meta.url), 'utf8');
  assert.match(astroConfig, /logger: \{ entrypoint: '\.\/src\/lib\/log\.ts' \}/);

  const stack = [
    'Error: D1_ERROR: could not save robin@example.com with code Zx81kQp0aa77LmNn3Rt on /invitation/Zx81kQp0aa77LmNn3Rt/',
    '    at saveOpenReply (chunks/rsvp_Bx8f3k2j.mjs:12:34)',
    '    at async renderPageComponentWithProps (chunks/astro.mjs:99:1)',
  ].join('\n');
  const lines = [];
  const real = console.error;
  const realInfo = console.info;
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  console.error = (s) => lines.push(String(s));
  console.info = (s) => lines.push(String(s));
  try {
    const destination = log.default();
    // Where the site is built, lines are left whole for the hosts.
    destination.write({ label: null, level: 'error', message: stack, newLine: true });
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Cloudflare-Workers' }, configurable: true });
    destination.write({ label: null, level: 'error', message: stack, newLine: true });
    destination.write({ label: 'router', level: 'warn', message: 'a warning about pat@example.com', newLine: true });
  } finally {
    console.error = real;
    console.info = realInfo;
    if (nav) Object.defineProperty(globalThis, 'navigator', nav);
  }
  assert.match(lines[0], /robin@example\.com/);
  const [, onCloudflare, warning] = lines;
  assert.doesNotMatch(onCloudflare, /robin@example|Zx81kQp0aa77LmNn3Rt/);
  assert.match(onCloudflare, /D1_ERROR: could not save \[email\] with code \[code\] on \/invitation\/…\//);
  // The stack keeps the names of the site's own code, so the hosts can still find what broke.
  assert.match(onCloudflare, /at async renderPageComponentWithProps \(chunks\/astro\.mjs:99:1\)/);
  assert.doesNotMatch(warning, /pat@example/);
});

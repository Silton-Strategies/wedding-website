// Guards for how the sign-in caps treat shared networks and old sign-ins: one person's wrong tries on
// a venue's Wi-Fi hold the network up for minutes, not the rest of the day; IPv6 visitors are counted
// by their own /64; only a sign-in that would still work skips the cap across everyone; the demo
// writes nothing for any password; made-up cookies don't read the database on every request; "Sign
// everyone out" leaves each visitor's count where it was; and one household's reply saves are capped
// for the day. Each one fails if the problem it guards against comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
import { DEMO_SKIP } from './support/sample-shape.mjs';

const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, signEveryoneOut } = await import('../src/lib/admin.ts');
const auth = await import('../src/lib/auth.ts');
const { guestPassword, adminPassword } = await import('../src/lib/env.ts');

// Throwaway passwords made up for these tests.
const GUEST = 'paper lantern garden';
const ADMIN = 'throwaway-admin-password-one';
const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');

async function site(env = {}) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN, ...env };
  await ensureSchema();
}
/** Rows the database has written since it opened, so a test can see that a step wrote nothing. */
const writes = () => globalThis.testEnv.DB.sqlite.prepare('SELECT total_changes() AS n').get().n;

// The clock is held still at a set time, so a day never turns over in the middle of a test.
const START = Date.parse('2026-06-01T08:00:00Z');
const realNow = Date.now;
let minutesOn = 0;
Date.now = () => START + minutesOn * 60_000;
/** Moves the held clock on. */
const wait = (minutes) => { minutesOn += minutes; };

const post = (ip, cookie) => new Request('https://x.test/', { method: 'POST', headers: { 'cf-connecting-ip': ip, ...(cookie ? { cookie: `__Host-site=${cookie}` } : {}) } });

/** What the guest door does with one try, in the same order as src/pages/sign-in.astro. */
async function guestDoor(ip, typed, cookie) {
  const req = post(ip, cookie);
  const attempt = await auth.guestTry(req, typed);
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
  const req = post(ip, cookie);
  const attempt = await auth.adminTry(req, typed);
  if (!attempt.allowed) return 'limited';
  if (await auth.passwordMatches(typed, adminPassword(), 'admin')) {
    await attempt.giveBack();
    await auth.adminSignedIn(req);
    return 'in';
  }
  return 'wrong';
}

const tally = (results) => results.reduce((t, r) => ({ ...t, [r]: (t[r] ?? 0) + 1 }), {});

/** A sign-in cookie made the way the site makes one. */
async function cookieFor(role, household, codeHash) {
  let value;
  await auth.startSession({ set: (_, v) => { value = v; } }, new URL('https://x.test/'), role, household, codeHash);
  return value;
}

/** Strangers on many addresses fill the guest cap across everyone for this ten-minute block. */
async function fillGuestCap() {
  let wrong = 0;
  for (let n = 0; wrong < auth.GUEST_ALL_PER_WINDOW; n++) wrong += tally(await Promise.all(Array.from({ length: auth.GUEST_PER_VISITOR }, () => guestDoor(`198.51.100.${n}`, 'guess')))).wrong ?? 0;
}

test('one prankster on a venue’s Wi-Fi holds the guests there up for minutes, not until midnight UTC', async () => {
  await site();
  const venue = '192.0.2.80';
  for (let i = 0; i < auth.GUEST_PER_VISITOR; i++) assert.equal(await guestDoor(venue, 'prank'), 'wrong');
  const held = await auth.guestTry(post(venue), 'still wrong');
  assert.equal(held.allowed, false);
  assert.deepEqual(held.refused, { siteWide: false, soon: true });
  const message = auth.tooManyTries('guest', held);
  assert.match(message, /A shared network, such as a venue’s or hotel’s Wi-Fi, counts as one connection\./);
  assert.match(message, /Please try again in about \d+ minutes/);
  assert.equal(await guestDoor(venue, GUEST), 'limited');
  // Ten minutes on, the guests there get in with the right password.
  wait(10);
  assert.equal(await guestDoor(venue, GUEST), 'in');

  // Only someone who keeps at it for hours uses up the day, and then the message says how long is left.
  await site();
  const day = [];
  for (let w = 0; w < 12; w++, wait(10)) for (let i = 0; i < auth.GUEST_PER_VISITOR; i++) day.push(await guestDoor('192.0.2.81', 'prank'));
  assert.equal(tally(day).wrong, auth.GUEST_PER_VISITOR_DAY);
  const allDay = await auth.guestTry(post('192.0.2.81'), GUEST);
  assert.deepEqual(allDay.refused, { siteWide: false, soon: false });
  assert.match(auth.tooManyTries('guest', allDay), /from this connection today\. A shared network.* Please try again in about \d+ hours/);
});

test('a prankster’s wrong admin passwords hold the host up for minutes, not until midnight UTC', async () => {
  await site();
  const venue = '192.0.2.82';
  for (let i = 0; i < auth.ADMIN_PER_VISITOR; i++) assert.equal(await adminDoor(venue, 'prank'), 'wrong');
  const held = await auth.adminTry(post(venue), ADMIN);
  assert.deepEqual(held.refused, { siteWide: false, soon: true });
  assert.match(auth.tooManyTries('admin', held), /in the last few minutes\. A shared network, such as a venue’s or hotel’s Wi-Fi, counts as one connection\. Please try again in about \d+ minutes\./);
  wait(10);
  assert.equal(await adminDoor(venue, ADMIN), 'in');
  // The day's cap still stops a script that keeps going, counting the first ten-minute block.
  const day = [];
  for (let w = 0; w < 8; w++, wait(10)) for (let i = 0; i < auth.ADMIN_PER_VISITOR; i++) day.push(await adminDoor(venue, 'prank'));
  assert.equal(tally(day).wrong, auth.ADMIN_PER_VISITOR_DAY - auth.ADMIN_PER_VISITOR);
  const allDay = await auth.adminTry(post(venue), ADMIN);
  assert.deepEqual(allDay.refused, { siteWide: false, soon: false });
  assert.match(auth.tooManyTries('admin', allDay), /midnight UTC, or change ADMIN_PASSWORD/);
});

test('IPv6 visitors are counted by their own /64, and the cap across everyone still holds a whole /48', async () => {
  await site();
  assert.equal(auth.ipNetwork('2001:db8:abcd:12::1', 64), '2001:db8:abcd:12::/64');
  assert.equal(auth.ipNetwork('2001:0db8:abcd:0012:ffff::9', 64), auth.ipNetwork('2001:db8:abcd:12::1', 64));
  for (let i = 0; i < auth.GUEST_PER_VISITOR; i++) assert.equal(await guestDoor('2001:db8:abcd:1::1', 'guess'), 'wrong');
  assert.equal(await guestDoor('2001:db8:abcd:1:ffff::2', 'guess'), 'limited');
  // A neighbor on the same carrier's /48 has a count of their own, once the /48's share of the cap
  // across everyone starts again.
  wait(10);
  assert.equal(await guestDoor('2001:db8:abcd:2::1', GUEST), 'in');
  assert.notEqual(await auth.clientBucket(post('2001:db8:abcd:2::1'), 'guest-pw'), await auth.clientBucket(post('2001:db8:abcd:1::1'), 'guest-pw'));

  // A stranger who moves through the /64s of one /48 adds no more than one /48's share to the cap across everyone.
  wait(10);
  const rotated = await Promise.all(Array.from({ length: 40 }, (_, n) => Array.from({ length: auth.GUEST_PER_VISITOR }, () => guestDoor(`2001:db8:beef:${n.toString(16)}::1`, 'guess'))).flat());
  assert.equal(tally(rotated).wrong, auth.GUEST_PER_NETWORK);

  // Made-up personal links have no cap across everyone, so their misses are still counted by /48.
  assert.equal(await auth.clientBucket(post('2001:db8:abcd:1::1'), 'link'), await auth.clientBucket(post('2001:db8:abcd:ff::1'), 'link'));
  assert.notEqual(await auth.clientBucket(post('2001:db8:abcd:1::1'), 'guest-pw'), await auth.clientBucket(post('2001:db8:abcd:ff::1'), 'guest-pw'));
});

test('only a sign-in that would still work skips the cap across everyone', async () => {
  await site();
  await importGuests([header,
    ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, ...slugs.map(() => 'Y')].join(','),
    ['H2', 'H2-1', '', 'Sam', 'Sample', 'adult', 0, ...slugs.map(() => 'Y')].join(','),
  ].join('\n'), 'https://x.test');
  const hash = (code) => auth.sha256(`link:${code}`);
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await hash('h1-made-up'), 'H1').run();
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await hash('h2-made-up'), 'H2').run();
  const live = await cookieFor('household', 'H1', await hash('h1-made-up'));
  const replaced = await cookieFor('household', 'H2', await hash('h2-made-up'));
  const removed = await cookieFor('household', 'H3', await hash('h3-made-up'));
  const oldPassword = await cookieFor('guest');
  // The hosts replace H2's link and change the guest password because the old one leaked.
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await hash('h2-newer'), 'H2').run();
  globalThis.testEnv.GUEST_PASSWORD = 'copper kettle meadow';
  const current = await cookieFor('guest');

  await fillGuestCap();
  const newPassword = 'copper kettle meadow';
  assert.equal(await guestDoor('203.0.113.40', newPassword), 'limited');
  assert.equal(await guestDoor('203.0.113.41', newPassword, live), 'limited', 'a personal link gives no room past the guest password cap');
  assert.equal(await guestDoor('203.0.113.42', newPassword, current), 'in');
  assert.equal(await guestDoor('203.0.113.43', 'guess', replaced), 'limited', 'a replaced link gets no room past the cap');
  assert.equal(await guestDoor('203.0.113.44', 'guess', removed), 'limited', 'a removed household gets no room past the cap');
  assert.equal(await guestDoor('203.0.113.45', 'guess', oldPassword), 'limited', 'a sign-in from the old password gets no room past the cap');

  // An admin sign-in that has run out still counts, while one from an old admin password doesn't.
  const host = await cookieFor('admin');
  globalThis.testEnv.ADMIN_PASSWORD = 'throwaway-admin-password-two';
  const hostNow = await cookieFor('admin');
  wait(13 * 60);
  const burst = Array.from({ length: 10 }, (_, n) => Array.from({ length: auth.ADMIN_PER_VISITOR }, () => adminDoor(`198.51.100.${n}`, 'nope'))).flat();
  assert.equal(tally(await Promise.all(burst)).wrong, auth.ADMIN_ALL_PER_WINDOW);
  assert.equal(await adminDoor('203.0.113.46', 'throwaway-admin-password-two', hostNow), 'in');
  assert.equal(await adminDoor('203.0.113.47', 'throwaway-admin-password-two', host), 'limited');
});

test('the demo writes nothing for right or wrong passwords', { skip: DEMO_SKIP }, async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'true' };
  await ensureSchema();
  await cookieFor('guest');
  const before = writes();
  for (let i = 0; i < 30; i++) {
    assert.equal(await guestDoor(`198.51.100.${i}`, 'welcome'), 'in');
    assert.equal(await adminDoor(`198.51.100.${i}`, 'demo-admin-password'), 'in');
    await cookieFor('guest');
    await cookieFor('admin');
  }
  assert.equal(writes(), before, 'a loop of right demo sign-ins writes nothing');
  assert.equal(await auth.takeReplySave('H1'), true);
  assert.equal(writes(), before, 'the demo counts no reply saves');

  for (let i = 0; i < auth.ADMIN_PER_VISITOR * 3; i++) assert.equal(await adminDoor('192.0.2.90', 'nope'), 'wrong');
  for (let i = 0; i < auth.GUEST_PER_VISITOR * 3; i++) assert.equal(await guestDoor('2001:db8:90::1', 'nope'), 'wrong');
  assert.equal((await auth.openReplyTry(post('192.0.2.90'))).allowed, true);
  assert.equal(writes(), before, 'wrong demo passwords write nothing either');
  assert.equal(await adminDoor('192.0.2.90', 'demo-admin-password'), 'in');
});

test('made-up cookies don’t make the site read its key from the database on every request', async () => {
  await site();
  // Counts reads of the signing key.
  let reads = 0;
  const real = globalThis.testEnv.DB;
  globalThis.testEnv.DB = {
    ...real,
    prepare(sql) {
      const st = real.prepare(sql);
      return { ...st, bind: (...args) => { if (/FROM settings/.test(sql) && args[0] === 'signing_key') reads++; return st.bind(...args); } };
    },
  };
  const url = new URL('https://x.test/');
  const jar = (value) => ({ get: () => ({ value }) });
  const good = await cookieFor('guest');
  const forged = `${good.split('.')[0]}.${Buffer.alloc(32, 7).toString('base64url')}`;
  const nonsense = 'not-a-cookie.at-all';
  reads = 0;
  for (let i = 0; i < 50; i++) {
    assert.equal(await auth.readSession(jar(forged), url), null);
    assert.equal(await auth.readSession(jar(nonsense), url), null);
  }
  assert.equal(reads, 0);
  // A few seconds on, one made-up cookie that reads like a sign-in looks once, and the rest wait again.
  wait(0.1);
  for (let i = 0; i < 50; i++) await auth.readSession(jar(forged), url);
  assert.equal(reads, 1);
  // A real sign-in still works throughout.
  assert.ok(await auth.readSession(jar(good), url));
  globalThis.testEnv.DB = real;
});

test('Sign everyone out leaves each visitor’s count where it was', async () => {
  await site();
  const before = await auth.clientBucket(post('192.0.2.95'), 'guest-pw');
  for (let i = 0; i < auth.GUEST_PER_VISITOR - 1; i++) assert.equal(await guestDoor('192.0.2.95', 'guess'), 'wrong');
  await signEveryoneOut();
  assert.equal(await auth.clientBucket(post('192.0.2.95'), 'guest-pw'), before);
  assert.equal(await guestDoor('192.0.2.95', 'guess'), 'wrong');
  assert.equal(await guestDoor('192.0.2.95', 'guess'), 'limited');
});

test('one household’s reply saves stop at the day’s cap, and a save that wasn’t made gives its place back', async () => {
  await site();
  for (let i = 0; i < auth.REPLY_SAVES_PER_DAY; i++) assert.equal(await auth.takeReplySave('H1'), true);
  assert.equal(await auth.takeReplySave('H1'), false);
  const before = writes();
  assert.equal(await auth.takeReplySave('H1'), false);
  assert.equal(writes(), before, 'a refused save writes nothing');
  // Another household has its own count.
  assert.equal(await auth.takeReplySave('H2'), true);
  await auth.giveBackReplySave('H1');
  assert.equal(await auth.takeReplySave('H1'), true);
  assert.equal(await auth.takeReplySave('H1'), false);
  // The next day starts fresh.
  wait(24 * 60);
  assert.equal(await auth.takeReplySave('H1'), true);
});

test.after(() => { Date.now = realNow; });

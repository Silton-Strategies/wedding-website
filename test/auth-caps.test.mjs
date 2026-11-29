// Guards for the caps one person can't fill alone: one machine handed a whole IPv6 /48 can't use up
// the guest or admin cap across everyone, or the shared-password replies, by moving through its /64s;
// the replies have a cap for the day across everyone; opening a real personal link never reads the
// whole table of counts, while old counts are still cleared once a day; and the demo counts nothing.
// Each one fails if the problem it guards against comes back.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
import { DEMO_SKIP } from './support/sample-shape.mjs';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const auth = await import('../src/lib/auth.ts');
const { guestPassword, adminPassword } = await import('../src/lib/env.ts');
const container = await experimental_AstroContainer.create();
const linkPage = (await import('../src/pages/invitation/[code].astro')).default;

// Throwaway passwords made up for these tests.
const GUEST = 'paper lantern garden';
const ADMIN = 'throwaway-admin-password-one';
const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');

async function site(env = {}) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN, ...env };
  await ensureSchema();
}
const sqlite = () => globalThis.testEnv.DB.sqlite;
const writes = () => sqlite().prepare('SELECT total_changes() AS n').get().n;

// The clock is held still, each test a day after the last, so no ten-minute block or day turns over mid-test.
const realNow = Date.now;
let at = Date.parse('2026-06-01T08:00:00Z');
Date.now = () => at;
const wait = (minutes) => { at += minutes * 60_000; };
const nextDay = () => { at = Date.parse(new Date(at + 86400_000).toISOString().slice(0, 10) + 'T08:00:00Z'); };
test.after(() => { Date.now = realNow; });

const post = (ip, cookie) => new Request('https://x.test/', { method: 'POST', headers: { 'cf-connecting-ip': ip, ...(cookie ? { cookie: `__Host-site=${cookie}` } : {}) } });

/** What the guest door does with one try, in the same order as src/pages/sign-in.astro. */
async function guestDoor(ip, typed) {
  const req = post(ip);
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
async function adminDoor(ip, typed) {
  const req = post(ip);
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
/** An address in the n-th /64 of one /48. */
const inOne48 = (n) => `2001:db8:4800:${n.toString(16)}::1`;

async function cookieFor(role) {
  let value;
  await auth.startSession({ set: (_, v) => { value = v; } }, new URL('https://x.test/'), role);
  return value;
}

test('wrong admin passwords sent at once from every /64 of one /48 can’t fill the admin cap across everyone', async () => {
  nextDay();
  await site();
  const burst = await Promise.all(Array.from({ length: 80 }, (_, n) => adminDoor(inOne48(n), 'nope')));
  assert.equal(tally(burst).wrong, auth.ADMIN_PER_NETWORK);
  assert.ok(auth.ADMIN_PER_NETWORK * 3 < auth.ADMIN_ALL_PER_WINDOW, 'a /48 adds well under the cap across everyone');
  // The host, on a fresh network that has never signed in, still gets in.
  assert.equal(await adminDoor('203.0.113.10', ADMIN), 'in');
  assert.equal(await adminDoor('2001:db8:77:1::1', ADMIN), 'in');
  // Someone else in the same /48 hears that many places sent wrong tries, and that it lifts within minutes.
  const held = await auth.adminTry(post(inOne48(500)));
  assert.deepEqual(held.refused, { siteWide: true, soon: true });
  assert.match(auth.tooManyTries('admin', held), /from many places in the last few minutes/);

  // Many /48s together still stop at the cap across everyone.
  wait(10);
  const many = await Promise.all(Array.from({ length: 100 }, (_, n) => adminDoor(`2001:db8:${(0x4900 + (n % 10)).toString(16)}:${n.toString(16)}::1`, 'nope')));
  assert.equal(tally(many).wrong, auth.ADMIN_ALL_PER_WINDOW);
});

test('wrong guest passwords sent at once from every /64 of one /48 can’t fill the guest cap across everyone', async () => {
  nextDay();
  await site();
  const burst = await Promise.all(Array.from({ length: 100 }, (_, n) => guestDoor(inOne48(n), 'guess')));
  assert.equal(tally(burst).wrong, auth.GUEST_PER_NETWORK);
  assert.ok(auth.GUEST_PER_NETWORK * 3 <= auth.GUEST_ALL_PER_WINDOW, 'a /48 adds well under the cap across everyone');
  // A first-time guest elsewhere gets in.
  assert.equal(await guestDoor('203.0.113.11', GUEST), 'in');
  assert.equal(await guestDoor('2001:db8:77:2::1', GUEST), 'in');
  const held = await auth.guestTry(post(inOne48(500)));
  assert.deepEqual(held.refused, { siteWide: true, soon: true });
  assert.match(auth.tooManyTries('guest', held), /Too many tries from many people in the last few minutes/);
  // Ten minutes on, the /48 has its share again.
  wait(10);
  assert.equal(await guestDoor(inOne48(501), GUEST), 'in');
});

test('IPv4 visitors are counted as before, with no count for a wider network', async () => {
  nextDay();
  await site();
  for (let i = 0; i < auth.GUEST_PER_VISITOR; i++) assert.equal(await guestDoor('192.0.2.30', 'guess'), 'wrong');
  for (let i = 0; i < auth.ADMIN_PER_VISITOR; i++) assert.equal(await adminDoor('192.0.2.30', 'nope'), 'wrong');
  assert.equal(await guestDoor('192.0.2.31', 'guess'), 'wrong');
  assert.equal(sqlite().prepare("SELECT COUNT(*) AS n FROM attempts WHERE bucket LIKE '%-net:%'").get().n, 0);
});

test('one /48 can’t close shared-password replies for everyone, and junk stops at a cap for the day', async () => {
  nextDay();
  await site();
  // Eight /64s in one /48, each signed in on its own, send five replies each.
  const sent = await Promise.all(Array.from({ length: 8 }, async (_, n) => {
    const c = await cookieFor('guest');
    return Promise.all(Array.from({ length: 5 }, async () => (await auth.openReplyTry(post(inOne48(n), c))).allowed));
  }));
  assert.equal(sent.flat().filter(Boolean).length, auth.OPEN_REPLIES_PER_NETWORK);
  // A real guest elsewhere still replies.
  assert.equal((await auth.openReplyTry(post('192.0.2.150', await cookieFor('guest')))).allowed, true);
  assert.equal((await auth.openReplyTry(post('2001:db8:77:3::1', await cookieFor('guest')))).allowed, true);

  // Over the day, one /48 adds no more than its daily share, however many /64s and sign-ins it uses.
  let fromOne48 = auth.OPEN_REPLIES_PER_NETWORK;
  for (let w = 1; w < 12; w++) {
    wait(10);
    for (let n = 0; n < 4; n++) {
      const c = await cookieFor('guest');
      for (let i = 0; i < 5; i++) if ((await auth.openReplyTry(post(inOne48(w * 16 + n), c))).allowed) fromOne48++;
    }
  }
  assert.equal(fromOne48, auth.OPEN_REPLIES_PER_NETWORK_DAY);

  // Many addresses together stop at the day's cap across everyone, and hear that it lasts the day.
  nextDay();
  let saved = 0;
  let refused;
  for (let w = 0; w < 14 && !refused; w++, wait(10)) {
    for (let n = 0; n < 40 && !refused; n++) {
      const attempt = await auth.openReplyTry(post(`198.51.${w}.${n}`, await cookieFor('guest')));
      if (attempt.allowed) saved++;
      else if (!attempt.refused.soon) refused = attempt;
    }
  }
  assert.equal(saved, auth.OPEN_REPLIES_ALL_PER_DAY);
  assert.deepEqual(refused.refused, { siteWide: true, soon: false });
  assert.ok(auth.OPEN_REPLIES_ALL_PER_DAY > auth.OPEN_REPLIES_ALL_PER_WINDOW);
  // The next day starts fresh.
  nextDay();
  assert.equal((await auth.openReplyTry(post('192.0.2.151', await cookieFor('guest')))).allowed, true);
});

/** Renders the personal link page as the middleware would hand it over. */
async function tapLink(code, ip = '192.0.2.70') {
  const res = await container.renderToResponse(linkPage, {
    request: new Request('https://x.test/invitation/open/', {
      method: 'POST', body: new URLSearchParams({ code }), headers: { 'cf-connecting-ip': ip, 'content-type': 'application/x-www-form-urlencoded' },
    }),
    locals: { session: null, returnTo: '/' },
    params: { code: 'open' },
  });
  return res.status;
}

/** Notes every statement sent to the database while `fn` runs. */
async function statements(fn) {
  const real = globalThis.testEnv.DB;
  const seen = [];
  globalThis.testEnv.DB = { ...real, prepare(sql) { seen.push(sql); return real.prepare(sql); }, batch: (s) => { seen.push(...s.map((x) => x.sql)); return real.batch(s); } };
  try { await fn(); } finally { globalThis.testEnv.DB = real; }
  return seen;
}

test('opening a real personal link never reads the whole table of counts, and old counts still go once a day', async () => {
  nextDay();
  await site();
  await importGuests([header, ['H1', 'H1-1', '', 'Pat', 'Tester', 'adult', 0, ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const code = 'test-code-made-up';
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await auth.sha256(`link:${code}`), 'H1').run();
  const day = (n) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);
  const add = (bucket, d) => db().prepare('INSERT INTO attempts (bucket, day, count) VALUES (?, ?, 5)').bind(bucket, d).run();
  // Strangers have filled the table.
  for (let i = 0; i < 200; i++) await add(`guest-pw:stranger-${i}`, day(1));
  await add('someone-else', day(5));
  // The first link open of the day clears counts over three days old.
  assert.equal(await tapLink(code), 302);
  assert.equal(sqlite().prepare("SELECT COUNT(*) AS n FROM attempts WHERE bucket = 'someone-else'").get().n, 0);

  // Every later open that day touches only this visitor's own counts.
  await add('someone-else', day(5));
  const sent = await statements(async () => {
    for (let i = 0; i < 5; i++) assert.equal(await tapLink(code, `192.0.2.${71 + i}`), 302);
  });
  const touching = sent.filter((sql) => /\battempts\b/.test(sql));
  assert.ok(touching.length > 0);
  for (const sql of touching) {
    const plan = sqlite().prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...Array((sql.match(/\?/g) ?? []).length).fill('x')).map((r) => r.detail).join('; ');
    assert.doesNotMatch(plan, /SCAN attempts/, `${sql} reads the whole table: ${plan}`);
    assert.match(sql, /bucket = \?/, `${sql} reaches past this visitor's own counts`);
  }
  assert.equal(sqlite().prepare("SELECT COUNT(*) AS n FROM attempts WHERE bucket = 'someone-else'").get().n, 1, 'the day’s cleanup already ran');

  // The next day, the first open clears it again.
  nextDay();
  assert.equal(await tapLink(code), 302);
  assert.equal(sqlite().prepare("SELECT COUNT(*) AS n FROM attempts WHERE bucket = 'someone-else'").get().n, 0);
});

test('the demo counts no made-up links and no shared-password replies', { skip: DEMO_SKIP }, async () => {
  nextDay();
  await site({ DEMO_MODE: 'true', GUEST_PASSWORD: undefined, ADMIN_PASSWORD: undefined });
  // The site's two keys are made once, on first use.
  await cookieFor('guest');
  await auth.clientBucket(post('192.0.2.1'), 'link');
  const before = writes();
  for (let i = 0; i < 80; i++) assert.equal(await tapLink(`made-up-${i}`, `2001:db8:${i.toString(16)}::1`), 404);
  for (let i = 0; i < 40; i++) assert.equal((await auth.openReplyTry(post(inOne48(i), await cookieFor('guest')))).allowed, true);
  assert.equal(writes(), before);
});

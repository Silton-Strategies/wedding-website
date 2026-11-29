// Guards for sign-ins sent at the same moment: a try turned away only because others were still being
// checked gets one more go, and if it is still turned away it is told the crowd was a moment's, never
// that its own connection tried too often; and right passwords sent at once from one connection stop
// exactly at the day's cap on fresh sign-ins. Each one fails if the problem it guards against comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

const { ensureSchema } = await import('../src/lib/db.ts');
const auth = await import('../src/lib/auth.ts');
const { guestPassword } = await import('../src/lib/env.ts');

// Throwaway password made up for these tests.
const GUEST = 'paper lantern garden';

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: 'throwaway-admin-password-one' };
  await ensureSchema();
}

// The clock is held still, each test a day after the last, so no ten-minute block or day turns over mid-test.
const realNow = Date.now;
let at = Date.parse('2026-06-01T08:00:00Z');
Date.now = () => at;
test.beforeEach(() => { at = Date.parse(new Date(at + 86400_000).toISOString().slice(0, 10) + 'T08:00:00Z'); });
test.after(() => { Date.now = realNow; });

const post = (ip) => new Request('https://x.test/', { method: 'POST', headers: { 'cf-connecting-ip': ip } });

/** What the guest door does with one try, in the same order as src/pages/sign-in.astro, with what it says when it refuses. */
async function guestDoor(ip, typed) {
  const req = post(ip);
  const attempt = await auth.guestTry(req);
  if (!attempt.allowed) return auth.tooManyTries('guest', attempt);
  if (await auth.passwordMatches(typed, guestPassword(), 'guest')) {
    await attempt.giveBack();
    return (await auth.guestSignedIn(req)) ? 'in' : auth.tooManyTries('guest', auth.signInsUsedUp());
  }
  await attempt.wrongPassword?.();
  return 'wrong';
}

/**
 * Runs `before` and `after` around the next reads of the counts (the batch takeTry reads them with after a
 * refusal), one pair for each read in order, so a test can free or fill a cap at exactly that moment.
 */
function aroundReads(steps) {
  const d1 = globalThis.testEnv.DB;
  const real = d1.batch;
  let busy = false;
  d1.batch = async (stmts) => {
    const step = !busy && stmts.every((s) => /^SELECT count FROM attempts/.test(s.sql)) ? steps.shift() : undefined;
    if (!step) return real(stmts);
    busy = true;
    try {
      await step.before?.();
      const out = await real(stmts);
      await step.after?.();
      return out;
    } finally { busy = false; }
  };
}

const CAP = [{ bucket: 'crowd-test', perWindow: 3, siteWide: true }];

test('a try refused while others were still being checked gets one more go, and gets in when they gave their places back', async () => {
  await site();
  const held = [];
  for (let n = 0; n < 3; n++) held.push(await auth.takeTry(CAP));
  // One of the tries holding a place turns out to be right and gives it back while this one is refused.
  aroundReads([{ before: () => held[0].giveBack() }]);
  const t = await auth.takeTry(CAP);
  assert.equal(t.allowed, true);
});

test('a try refused twice by a crowd that has gone a moment later is told to try again in a few seconds', async () => {
  await site();
  const held = [];
  for (let n = 0; n < 3; n++) held.push(await auth.takeTry(CAP));
  let other;
  aroundReads([
    // A place comes free, and another try sent at the same moment takes it before this one's second go.
    { before: () => held[0].giveBack(), after: async () => { other = await auth.takeTry(CAP); } },
    // That try is checked and gives its place back too, so nothing reads full afterwards.
    { before: () => other.giveBack() },
  ]);
  const t = await auth.takeTry(CAP);
  assert.equal(t.allowed, false);
  assert.equal(t.refused.crowded, true);
  assert.equal(auth.tooManyTries('guest', t), 'Lots of people are signing in right now. Please wait a few seconds and try again.');
  assert.equal(auth.tooManyTries('admin', t), 'Lots of sign-in tries arrived at the same moment. Please wait a few seconds and try again.');
});

test('a cap that is really full is still named, and a refused try writes nothing', async () => {
  await site();
  for (let n = 0; n < 3; n++) await auth.takeTry(CAP);
  const writes = () => globalThis.testEnv.DB.sqlite.prepare('SELECT total_changes() AS n').get().n;
  const before = writes();
  const t = await auth.takeTry(CAP);
  assert.equal(t.allowed, false);
  assert.deepEqual(t.refused, { siteWide: true, soon: true });
  assert.equal(writes(), before);
});

test('right passwords sent at once from many connections are never told their own connection tried too often', async () => {
  await site();
  const said = await Promise.all(Array.from({ length: 40 }, (_, n) => guestDoor(`198.51.100.${n + 1}`, GUEST)));
  assert.ok(said.includes('in'));
  for (const s of said) assert.doesNotMatch(s, /from this connection/);
});

test('right passwords sent at once from one connection stop exactly at the day’s cap on fresh sign-ins', async () => {
  await site();
  // One IPv6 /64, which has the visitor's cap. An IPv4 address has a shared network's (shared-ipv4-sign-ins.test.mjs).
  const venue = '2001:db8:44:1::1';
  for (let n = 1; n < auth.GUEST_SIGN_INS_PER_VISITOR_DAY; n++) assert.equal(await guestDoor(venue, GUEST), 'in', `sign-in ${n}`);
  const burst = await Promise.all(Array.from({ length: 6 }, () => guestDoor(venue, GUEST)));
  assert.equal(burst.filter((s) => s === 'in').length, 1);
  for (const s of burst.filter((x) => x !== 'in')) assert.match(s, /^Too many tries from this connection today\./);
  assert.match(await guestDoor(venue, GUEST), /^Too many tries from this connection today\./);
});

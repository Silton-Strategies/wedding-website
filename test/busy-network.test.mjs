// Guards for an IPv6 /48 whose day of fresh guest sign-ins is used up: right passwords there keep their
// place on the few sign-ins left every ten minutes, so the database's writes stay small, while wrong
// passwords give theirs back once compared, so strangers on the same phone carrier can't fill those places
// and keep its guests out. Each one fails if the problem it guards against comes back.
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
const tally = (results) => results.reduce((t, r) => ({ ...t, [r]: (t[r] ?? 0) + 1 }), {});

// The clock is held still, each test a day after the last, so no ten-minute block or day turns over mid-test.
const realNow = Date.now;
let at = Date.parse('2026-06-01T08:00:00Z');
Date.now = () => at;
const wait = (minutes) => { at += minutes * 60_000; };
test.beforeEach(() => { at = Date.parse(new Date(at + 86400_000).toISOString().slice(0, 10) + 'T08:00:00Z'); });
test.after(() => { Date.now = realNow; });

const post = (ip) => new Request('https://x.test/', { method: 'POST', headers: { 'cf-connecting-ip': ip } });

/** What the guest door does with one try, in the same order as src/pages/sign-in.astro. */
async function guestDoor(ip, typed) {
  const req = post(ip);
  const attempt = await auth.guestTry(req);
  if (!attempt.allowed) return 'limited';
  if (await auth.passwordMatches(typed, guestPassword(), 'guest')) {
    await attempt.giveBack();
    return (await auth.guestSignedIn(req)) ? 'in' : 'limited';
  }
  await attempt.wrongPassword?.();
  return 'wrong';
}

/** Fills one /48's day of fresh sign-ins the way one person with the password can: clearing cookies over and over on 3 /64s. */
async function makeBusy(prefix) {
  for (let i = 0; i < auth.GUEST_SIGN_INS_PER_NETWORK_DAY; i++) assert.equal(await guestDoor(`${prefix}:${i % 3}::1`, GUEST), 'in');
}

test('strangers’ wrong passwords on a busy /48 don’t keep its guests out', async () => {
  await site();
  await makeBusy('2001:db8:99');
  // Strangers with no password send wrong guesses from the same /48, one after another and all at once,
  // staying inside the /48's share of the cap across everyone, which holds down their guessing.
  for (let n = 0; n < 4; n++) assert.equal(await guestDoor(`2001:db8:99:${(100 + n).toString(16)}::1`, 'guess'), 'wrong');
  const guesses = await Promise.all(Array.from({ length: auth.GUEST_SIGN_INS_PER_BUSY_NETWORK }, (_, n) => guestDoor(`2001:db8:99:${(200 + n).toString(16)}::1`, 'guess')));
  assert.equal(tally(guesses).limited, undefined);
  // Guests arriving after them still get every one of the ten minutes' sign-ins.
  const guests = [];
  for (let n = 0; n < auth.GUEST_SIGN_INS_PER_BUSY_NETWORK + 3; n++) guests.push(await guestDoor(`2001:db8:99:${(300 + n).toString(16)}::1`, GUEST));
  assert.equal(tally(guests).in, auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);
});

test('right passwords on a busy /48 keep their places, so fresh sign-ins there stay few', async () => {
  await site();
  await makeBusy('2001:db8:9b');
  const burst = await Promise.all(Array.from({ length: 20 }, (_, n) => guestDoor(`2001:db8:9b:${(100 + n).toString(16)}::1`, GUEST)));
  assert.equal(tally(burst).in, auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);
  // The next ten minutes bring a few more, and no more than that.
  wait(10);
  const next = [];
  for (let n = 0; n < 10; n++) next.push(await guestDoor(`2001:db8:9b:${(200 + n).toString(16)}::1`, GUEST));
  assert.equal(tally(next).in, auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);
});

test('a wrong password gives back only its place on the busy cap, and only once', async () => {
  await site();
  await makeBusy('2001:db8:9c');
  const req = post('2001:db8:9c:100::1');
  const attempt = await auth.guestTry(req);
  assert.equal(attempt.allowed, true);
  const writes = () => globalThis.testEnv.DB.sqlite.prepare('SELECT total_changes() AS n').get().n;
  const before = writes();
  await attempt.wrongPassword();
  await attempt.wrongPassword();
  assert.equal(writes(), before + 1);
  // Off a /48 that isn't busy, a wrong password writes nothing more.
  const calm = await auth.guestTry(post('2001:db8:9d:1::1'));
  const then = writes();
  await calm.wrongPassword();
  assert.equal(writes(), then);
});

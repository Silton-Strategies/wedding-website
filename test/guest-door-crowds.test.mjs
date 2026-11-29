// Guards for crowds at the guest door: a guest who mistypes and then gets the password right takes
// their own typos back off the caps shared with others, so a crowd typing a printed password doesn't
// close the door for those still arriving, while a stranger is held to those caps exactly as before,
// even with right and wrong passwords sent at the same moment; and one person who fills an IPv6 /48's
// day of fresh sign-ins holds the rest of that /48 to a few sign-ins every ten minutes rather than
// shutting it out until midnight UTC. Each one fails if the problem it guards against comes back.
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
const sqlite = () => globalThis.testEnv.DB.sqlite;
const writes = () => sqlite().prepare('SELECT total_changes() AS n').get().n;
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
    // As src/pages/sign-in.astro: the right password still waits for a place among the day's sign-ins.
    return (await auth.guestSignedIn(req)) ? 'in' : 'limited';
  }
  await attempt.wrongPassword?.();
  return 'wrong';
}

/** The stored count of a shared cap in this ten-minute block: across everyone, or one /48's share of it. */
async function sharedCount(ip) {
  const block = new Date(at);
  block.setUTCMinutes(Math.floor(block.getUTCMinutes() / 10) * 10, 0, 0);
  const bucket = await auth.resolveBucket(ip ? await auth.clientBucket(post(ip), 'guest-net', 48) : 'guest-pw:all');
  return sqlite().prepare('SELECT count FROM attempts WHERE bucket = ? AND day = ?').get(bucket, block.toISOString().slice(0, 16))?.count ?? 0;
}

test('a crowd that mistypes once and then gets the password right never fills the cap across everyone', async () => {
  await site();
  // Guests arriving one after another, each on a phone of its own, many on one carrier's IPv6 /48.
  for (let n = 0; n < 60; n++) {
    const phone = n % 2 ? `198.51.100.${n}` : `2001:db8:77:${n.toString(16)}::1`;
    assert.equal(await guestDoor(phone, 'paper lantern gardn'), 'wrong', `phone ${n}'s typo`);
    assert.equal(await guestDoor(phone, GUEST), 'in', `phone ${n}`);
  }
  assert.equal(await sharedCount(), 0);
  assert.equal(await sharedCount('2001:db8:77::1'), 0);
  // So the next new phone, with no sign-in history, gets straight in.
  assert.equal(await guestDoor('203.0.113.9', GUEST), 'in');
  assert.equal(await guestDoor('2001:db8:77:ffff::1', GUEST), 'in');
});

test('a right password takes back only its own visitor’s tries, so strangers still stop at the cap', async () => {
  await site();
  // A guest mistypes twice, strangers send wrong guesses, and then the guest gets it right.
  assert.equal(await guestDoor('192.0.2.50', 'typo one'), 'wrong');
  assert.equal(await guestDoor('192.0.2.50', 'typo two'), 'wrong');
  let strangers = 0;
  for (let n = 0; n < 2; n++) strangers += tally(await Promise.all(Array.from({ length: 10 }, () => guestDoor(`198.51.100.${n}`, 'guess')))).wrong ?? 0;
  assert.equal(strangers, 20);
  assert.equal(await guestDoor('192.0.2.50', GUEST), 'in');
  assert.equal(await sharedCount(), 20, 'only the guest’s own two tries came off');
  // Signing in again from the same address finds nothing more of its own to take off.
  assert.equal(await guestDoor('192.0.2.50', GUEST), 'in');
  assert.equal(await sharedCount(), 20);

  // Strangers keep going from many more addresses, and get exactly the cap's worth of wrong guesses in all.
  for (let n = 2; n < 20; n++) strangers += tally(await Promise.all(Array.from({ length: 10 }, () => guestDoor(`198.51.100.${n}`, 'guess')))).wrong ?? 0;
  assert.equal(strangers, auth.GUEST_ALL_PER_WINDOW);
  assert.equal(await sharedCount(), auth.GUEST_ALL_PER_WINDOW);
  assert.equal(await guestDoor('203.0.113.10', GUEST), 'limited', 'a new visitor still waits for the next ten minutes');
});

test('right and wrong passwords sent at the same moment take off exactly the visitor’s own tries', async () => {
  for (let round = 0; round < 6; round++) {
    await site();
    const guest = '2001:db8:88:1::1';
    // The guest's phone sends wrong and right passwords all at once, in a different order each round,
    // while strangers on other networks and on the guest's own /48 send wrong guesses at the same moment.
    // Every try is counted before the password is compared, so together they just fit the /48's share.
    const typed = Array.from({ length: 6 }, (_, i) => ((i + round) % 2 ? GUEST : `typo ${i}`));
    if (round % 3 === 2) typed.reverse();
    const strangers = Array.from({ length: 8 }, (_, i) => (i % 2 ? `198.51.100.${i}` : `2001:db8:88:${(100 + i).toString(16)}::1`));
    const [ours, theirs] = await Promise.all([
      Promise.all(typed.map((t) => guestDoor(guest, t))),
      Promise.all(strangers.map((ip) => guestDoor(ip, 'guess'))),
    ]);
    assert.equal(tally(ours).limited, undefined);
    assert.equal(tally(theirs).wrong, strangers.length);
    // One more right password takes off whatever of the guest's own was counted after its last one.
    assert.equal(await guestDoor(guest, GUEST), 'in');
    const onGuestsNetwork = strangers.filter((ip) => ip.includes(':')).length;
    assert.equal(await sharedCount(guest), onGuestsNetwork, `round ${round}: the /48's count holds only the strangers' guesses`);
    assert.equal(await sharedCount(), strangers.length, `round ${round}: the count across everyone holds only the strangers' guesses`);
  }
});

test('a /48 whose day of fresh sign-ins is used up still lets a few browsers in every ten minutes', async () => {
  await site();
  // One person with the password clears cookies and signs in over and over from 3 /64s of a carrier's /48.
  for (let i = 0; i < auth.GUEST_SIGN_INS_PER_NETWORK_DAY; i++) assert.equal(await guestDoor(`2001:db8:99:${i % 3}::1`, GUEST), 'in');
  // Those /64s have used up their own day.
  assert.equal(await guestDoor('2001:db8:99:0::1', GUEST), 'limited');

  // Other guests on the same /48 still get in, a few every ten minutes, and are told it is for minutes.
  const now = [];
  for (let n = 0; n < 12; n++) now.push(await guestDoor(`2001:db8:99:${(100 + n).toString(16)}::1`, GUEST));
  assert.equal(tally(now).in, auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);
  const refused = await auth.guestTry(post('2001:db8:99:ff::1'));
  assert.deepEqual(refused.refused, { siteWide: true, soon: true });
  assert.match(auth.tooManyTries('guest', refused), /^Too many tries from many people in the last few minutes\. Please try again in about \d+ minutes, or use the personal link we sent you\.$/);

  // A burst at once is held to the same few, and a refused try writes nothing.
  wait(10);
  const burst = await Promise.all(Array.from({ length: 30 }, (_, n) => guestDoor(`2001:db8:99:${(200 + n).toString(16)}::1`, GUEST)));
  assert.equal(tally(burst).in, auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);
  const before = writes();
  assert.equal(await guestDoor('2001:db8:99:fff::1', GUEST), 'limited');
  assert.equal(writes(), before);

  // Another /48 isn't held up at all.
  assert.equal(await guestDoor('2001:db8:9a:1::1', GUEST), 'in');
});

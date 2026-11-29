// Guards for how the guest door groups IPv6 visitors. Each one fails if its problem comes back: a burst
// of right passwords from many /64s getting past a /48's day of fresh sign-ins, an IPv6 visitor losing
// their /64 and /48 counts on a zone that hands them made-up IPv4 addresses, or a visitor choosing a
// fresh count by sending the real-address header themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { ADMIN, GUEST } from './support/passwords.mjs';

const { ensureSchema } = await import('../src/lib/db.ts');
const auth = await import('../src/lib/auth.ts');
const { guestPassword } = await import('../src/lib/env.ts');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN };
  await ensureSchema();
}
const tally = (results) => results.filter((r) => r === 'in').length;

// The clock is held still, so no ten-minute block or day turns over mid-test.
const realNow = Date.now;
Date.now = () => Date.parse('2026-06-02T08:00:00Z');
test.after(() => { Date.now = realNow; });

const post = (ip, v6) => new Request('https://x.test/', { method: 'POST', headers: { 'cf-connecting-ip': ip, ...(v6 ? { 'cf-connecting-ipv6': v6 } : {}) } });

/** What the guest door does with one try, in the same order as src/pages/sign-in.astro. */
async function guestDoor(req, typed) {
  const attempt = await auth.guestTry(req);
  if (!attempt.allowed) return 'limited';
  if (await auth.passwordMatches(typed, guestPassword(), 'guest')) {
    await attempt.giveBack();
    return (await auth.guestSignedIn(req, attempt)) ? 'in' : 'limited';
  }
  await attempt.wrongPassword?.();
  return 'wrong';
}

test('a burst of right passwords from many /64s gets no more than the /48’s day, then the busy network’s few places', async () => {
  await site();
  const day = auth.GUEST_SIGN_INS_PER_NETWORK_DAY;
  // Someone with the password, clearing cookies over and over on 3 /64s, leaves one fresh sign-in in the /48's day.
  for (let i = 0; i < day - 1; i++) assert.equal(await guestDoor(post(`2001:db8:48:${i % 3}::1`), GUEST), 'in');
  const burst = await Promise.all(Array.from({ length: 20 }, (_, n) => guestDoor(post(`2001:db8:48:${(100 + n).toString(16)}::1`), GUEST)));
  assert.equal(tally(burst), 1 + auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);
});

test('an IPv6 visitor keeps their own counts when Cloudflare hands them a made-up IPv4 address', async () => {
  await site();
  // Two phones on one /64 that the zone gives different made-up addresses are still one visitor.
  const a = post('240.0.0.7', '2001:db8:5:6::a');
  const b = post('240.12.0.9', '2001:db8:5:6::b');
  assert.equal(auth.visitorAddress(a), '2001:db8:5:6::a');
  assert.equal(await auth.clientBucket(a, 'guest-pw'), await auth.clientBucket(b, 'guest-pw'));
  assert.equal(await auth.clientBucket(a, 'guest-pw'), await auth.clientBucket(post('2001:db8:5:6::c'), 'guest-pw'));
  // And the /48's share of the cap across everyone still holds them.
  const tries = [];
  for (let n = 0; n < auth.GUEST_PER_NETWORK + 2; n++) tries.push(await guestDoor(post(`240.1.0.${n}`, `2001:db8:5:${(10 + n).toString(16)}::1`), 'a wrong guess'));
  assert.equal(tries.filter((t) => t === 'wrong').length, auth.GUEST_PER_NETWORK);
});

test('a real IPv4 address ignores a real-address header the visitor sent themselves', async () => {
  await site();
  const sent = (n) => post('198.51.100.20', `2001:db8:${n}::1`);
  assert.equal(auth.visitorAddress(sent(1)), '198.51.100.20');
  assert.equal(await auth.clientBucket(sent(1), 'guest-pw'), await auth.clientBucket(sent(2), 'guest-pw'));
  const tries = [];
  for (let n = 0; n < auth.GUEST_PER_VISITOR + 2; n++) tries.push(await guestDoor(sent(n + 1), 'a wrong guess'));
  assert.equal(tries.filter((t) => t === 'wrong').length, auth.GUEST_PER_VISITOR);
});

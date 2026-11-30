// Guards for right guest passwords from one IPv4 address, which can be a whole venue's or hotel's
// Wi-Fi: it gets a network's day of fresh sign-ins, not one home's, and after that a few more every ten
// minutes instead of none until midnight UTC, told to wait minutes; the extra room lets no more wrong
// passwords through; and an IPv6 /64 still stops at its own day. Each one fails if the problem it
// guards against comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { ADMIN, GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const auth = await import('../src/lib/auth.ts');
const { guestPassword } = await import('../src/lib/env.ts');
const container = await experimental_AstroContainer.create();
const signInPage = (await import('../src/pages/sign-in.astro')).default;


async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN };
  await ensureSchema();
}
const post = (ip) => new Request('https://x.test/sign-in/', { method: 'POST', headers: { 'cf-connecting-ip': ip } });
const tally = (results) => results.reduce((t, r) => ({ ...t, [r]: (t[r] ?? 0) + 1 }), {});

/** What the guest door does with one try, in the same order as src/pages/sign-in.astro. */
async function guestDoor(ip, typed) {
  const req = post(ip);
  const attempt = await auth.guestTry(req);
  if (!attempt.allowed) return auth.tooManyTries('guest', attempt);
  if (await auth.passwordMatches(typed, guestPassword(), 'guest')) {
    await attempt.giveBack();
    return (await auth.guestSignedIn(req, attempt)) ? 'in' : auth.tooManyTries('guest', auth.signInsUsedUp(req));
  }
  await attempt.wrongPassword?.();
  return 'wrong';
}

// The clock holds still at the start of a ten-minute block, so no loop below crosses into a new one.
const realNow = Date.now;
let at = Date.parse('2026-06-01T15:00:00Z');
Date.now = () => at;
test.after(() => { Date.now = realNow; });

test('one IPv4 address gets a network’s day of fresh sign-ins, then a few every ten minutes', async () => {
  await site();
  const venue = '192.0.2.150';
  assert.ok(auth.GUEST_SIGN_INS_PER_NETWORK_DAY > auth.GUEST_SIGN_INS_PER_VISITOR_DAY);
  for (let n = 0; n < auth.GUEST_SIGN_INS_PER_NETWORK_DAY; n++) assert.equal(await guestDoor(venue, GUEST), 'in', `sign-in ${n + 1}`);

  // Past the day, a few more get in in each ten minutes, and the rest are told to wait minutes, not hours.
  const later = [];
  for (let n = 0; n < auth.GUEST_SIGN_INS_PER_BUSY_NETWORK + 3; n++) later.push(await guestDoor(venue, GUEST));
  assert.equal(tally(later).in, auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);
  for (const said of later.filter((s) => s !== 'in')) {
    assert.match(said, /in about \d+ minutes|in about a minute/);
    assert.doesNotMatch(said, /today|hours/);
  }
  // A burst can't get past the few places.
  at += 10 * 60_000;
  const burst = await Promise.all(Array.from({ length: 20 }, () => guestDoor(venue, GUEST)));
  assert.equal(tally(burst).in, auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);

  // The sign-in page itself says to wait minutes.
  const res = await container.renderToResponse(signInPage, {
    request: new Request('https://x.test/sign-in/', {
      method: 'POST', body: new URLSearchParams({ password: GUEST, to: '/' }),
      headers: { 'cf-connecting-ip': venue, 'content-type': 'application/x-www-form-urlencoded', origin: 'https://x.test' },
    }),
    locals: { session: null, returnTo: '/' },
  });
  assert.equal(res.status, 429);
  assert.doesNotMatch(await res.text(), /today/);
});

test('right passwords sent at once at the end of an IPv4 address’s day are told to wait minutes', async () => {
  await site();
  const venue = '192.0.2.151';
  for (let n = 1; n < auth.GUEST_SIGN_INS_PER_NETWORK_DAY; n++) await guestDoor(venue, GUEST);
  const burst = await Promise.all(Array.from({ length: 6 }, () => guestDoor(venue, GUEST)));
  // The day's last place goes to one of them. A try that reaches the door after that place is taken may get
  // one of the few places each ten-minute block still has, depending on which finishes first, as on a real site.
  const got = tally(burst).in ?? 0;
  assert.ok(got >= 1 && got <= 1 + auth.GUEST_SIGN_INS_PER_BUSY_NETWORK, `${got} of 6 got in`);
  for (const said of burst.filter((s) => s !== 'in')) assert.doesNotMatch(said, /today|hours/);
});

test('a busy IPv4 address gets no more room for wrong passwords, and wrong ones don’t use up its places', async () => {
  await site();
  const venue = '192.0.2.152';
  for (let n = 0; n < auth.GUEST_SIGN_INS_PER_NETWORK_DAY; n++) await guestDoor(venue, GUEST);
  const guesses = [];
  for (let n = 0; n < 2 * auth.GUEST_SIGN_INS_PER_VISITOR_DAY; n++) guesses.push(await guestDoor(venue, 'wrong guess'));
  // The room for typos stops growing at a limit well short of a network's day of sign-ins.
  const wrong = tally(guesses).wrong;
  assert.ok(wrong > 0 && wrong < auth.GUEST_SIGN_INS_PER_VISITOR_DAY, `${wrong} wrong passwords got through in ten minutes`);

  // Those wrong passwords took none of the few places right ones still get.
  at += 10 * 60_000;
  for (let n = 0; n < 3; n++) assert.equal(await guestDoor(venue, 'wrong guess'), 'wrong');
  const right = [];
  for (let n = 0; n < auth.GUEST_SIGN_INS_PER_BUSY_NETWORK; n++) right.push(await guestDoor(venue, GUEST));
  assert.equal(tally(right).in, auth.GUEST_SIGN_INS_PER_BUSY_NETWORK);
});

test('one IPv6 /64, a single home or phone, still stops at its own day of fresh sign-ins', async () => {
  await site();
  const home = '2001:db8:77:1::5';
  for (let n = 0; n < auth.GUEST_SIGN_INS_PER_VISITOR_DAY; n++) assert.equal(await guestDoor(home, GUEST), 'in');
  assert.match(await guestDoor(home, GUEST), /^Too many tries from this connection today\./);
});

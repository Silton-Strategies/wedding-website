// Guards for the admin door when ADMIN_PASSWORD breaks one of the kit's rules: anyone can open the door,
// and every guest knows the guest password, so the page never says what the admin password is like
// (the same as the guest password, or too short). It says only that the sign-in is off and that
// ADMIN_PASSWORD is the secret to change, and the Worker's log names the rule. Each one fails if the
// problem it guards against comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const container = await experimental_AstroContainer.create();
const door = (await import('../src/pages/admin/sign-in.astro')).default;


async function site(env) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ...env };
  await ensureSchema();
}
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ');

/** Sends a password to the admin door, and keeps what the page wrote to the log. */
async function tryDoor(password, site = 'https://x.test') {
  const logged = [];
  const real = console.error;
  console.error = (...args) => logged.push(args.join(' '));
  try {
    const res = await container.renderToResponse(door, {
      request: new Request(`${site}/admin/sign-in/`, {
        method: 'POST', body: new URLSearchParams({ password, to: '/admin/' }),
        headers: { 'cf-connecting-ip': '192.0.2.120', 'content-type': 'application/x-www-form-urlencoded', origin: site },
      }),
      locals: { session: null, returnTo: '/admin/' },
    });
    return { status: res.status, page: text(await res.text()), log: logged.join('\n') };
  } finally {
    console.error = real;
  }
}

test('an admin password that matches the guest password is named only in the log, which says which secret to change', async () => {
  // Case and spaces don't count as a difference for the guest password.
  const shouted = GUEST.toUpperCase();
  await site({ ADMIN_PASSWORD: shouted });
  const { status, page, log } = await tryDoor(shouted);
  assert.notEqual(status, 302);
  assert.match(page, /The admin sign-in is switched off/);
  assert.match(page, /change ADMIN_PASSWORD in Cloudflare/);
  assert.doesNotMatch(page, /guest password|GUEST_PASSWORD|same as|different from/i);
  assert.match(log, /ADMIN_PASSWORD is the same as GUEST_PASSWORD/);
  assert.match(log, /Change ADMIN_PASSWORD in Cloudflare, not GUEST_PASSWORD/);
});

test('an admin password that is too short is named only in the log', async () => {
  const short = GUEST.slice(0, 15);
  await site({ ADMIN_PASSWORD: short });
  const { page, log } = await tryDoor(short);
  assert.match(page, /The admin sign-in is switched off/);
  assert.match(page, /change ADMIN_PASSWORD in Cloudflare/);
  assert.doesNotMatch(page, /characters|short/i);
  assert.match(log, /ADMIN_PASSWORD must be at least 16 characters/);
  assert.match(log, /Change ADMIN_PASSWORD/);
});

test('an admin password that isn’t set says so on the page, because that tells no one anything about a password', async () => {
  await site({});
  const { page } = await tryDoor('anything at all here');
  assert.match(page, /The admin sign-in is switched off: ADMIN_PASSWORD isn’t set in Cloudflare/);
});

test('on the host’s own computer, the door points to .dev.vars, where the local site reads its passwords', async () => {
  await site({});
  const { page } = await tryDoor('anything at all here', 'http://localhost:4321');
  assert.match(page, /ADMIN_PASSWORD isn’t set in \.dev\.vars on this computer/);
  assert.match(page, /Copy \.dev\.vars\.example to a file named \.dev\.vars/);
  assert.doesNotMatch(page, /Cloudflare/);
  await site({ ADMIN_PASSWORD: GUEST.slice(0, 15) });
  assert.match((await tryDoor(GUEST.slice(0, 15), 'http://127.0.0.1:4321')).page, /change ADMIN_PASSWORD in \.dev\.vars on this computer/);
});

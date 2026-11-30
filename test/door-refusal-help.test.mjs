// Guards for what a guest is told when a door or the reply form turns them away. A site run on personal links
// alone, with no guest password, points a guest at the door to their link instead of saying the site isn't
// open. A guest given only the shared password, held up by strangers filling the cap across everyone, is told
// who can help, without the private way to reach the hosts reaching anyone who isn't signed in. A guest who
// has sent the day's shared-password replies from one sign-in is given the hosts' contact. Runs on this
// site's own config with one public event open to replies (support/config-shapes.mjs). Each one fails if the
// problem it guards against comes back.
import { useConfigShape } from './support/config-fixture.mjs';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdClock, noonOn } from './support/clock.mjs';
import { fakeD1 } from './support/d1.mjs';
import { ADMIN, GUEST } from './support/passwords.mjs';

useConfigShape('open-rsvp');
const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema } = await import('../src/lib/db.ts');
const { saveContact } = await import('../src/lib/contact.ts');
const auth = await import('../src/lib/auth.ts');
const container = await experimental_AstroContainer.create();
holdClock();
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();

const CONTACT = 'hosts@example.com';
async function site(env = {}) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN, ...env };
  await ensureSchema();
  await saveContact(CONTACT);
}
async function render(name, { session = null, path = '/', method = 'GET', form, ip = '192.0.2.1' } = {}) {
  const init = { method, headers: { 'cf-connecting-ip': ip } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request: new Request(`https://x.test${path}`, init), locals: { session, returnTo: path } });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const door = (password, ip) => render('sign-in', { path: '/sign-in/', method: 'POST', form: { password, to: '/' }, ip });

test('with no guest password, a guest at the door is pointed to their personal link, not told the site is shut', async () => {
  await site({ GUEST_PASSWORD: undefined });
  const page = text((await door('anything at all', '192.0.2.10')).html);
  assert.match(page, /This site opens with the personal link we sent you, not a password\. Open that link, or see “Lost your personal link, or need help\?” below\./);
  assert.doesNotMatch(page, /isn’t open to guests yet/);
  // With neither password set, the site really isn't set up yet.
  await site({ GUEST_PASSWORD: undefined, ADMIN_PASSWORD: undefined });
  assert.match(text((await door('anything at all', '192.0.2.10')).html), /The site isn’t open to guests yet/);
});

test('a guest kept out by strangers filling the door is told who can help, and never the hosts’ private contact', async () => {
  await site();
  // Strangers on three addresses fill the cap across everyone with wrong guesses.
  const per = auth.GUEST_ALL_PER_WINDOW / 3;
  for (const ip of ['198.51.100.1', '198.51.100.2', '198.51.100.3']) for (let n = 0; n < per; n++) assert.equal((await door('a wrong guess', ip)).res.status, 401);
  const kept = await door(GUEST, '203.0.113.9');
  assert.equal(kept.res.status, 429);
  const page = text(kept.html);
  assert.match(page, /Too many tries from many people in the last few minutes\..*or use the personal link we sent you\. If you weren’t sent a personal link, get in touch with /);
  assert.match(page, config.showNameOnDoor ? new RegExp(`get in touch with ${config.contact.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.`) : /get in touch with the people who invited you\./);
  assert.ok(!page.includes(CONTACT), 'the private contact stays private');
});

test('a guest who has sent the day’s replies from one sign-in is given the hosts’ contact', async () => {
  await site();
  const session = { r: 'guest', v: 'x', i: 'sign-in-one', exp: Date.now() + 3600_000 };
  const form = (n) => ({ attending: 'yes', name: `Guest Example ${n}`, email: `guest${n}@example.com`, adults: '1', ...(config.rsvp?.askChildren ? { children: '0' } : {}) });
  for (let n = 0; n < auth.OPEN_REPLIES_PER_SIGN_IN; n++) {
    assert.equal((await render('rsvp', { path: '/rsvp/', method: 'POST', session, form: form(n), ip: `192.0.2.${20 + n}` })).res.status, 303);
  }
  const refused = await render('rsvp', { path: '/rsvp/', method: 'POST', session, form: form(9), ip: '192.0.2.40' });
  assert.equal(refused.res.status, 429);
  assert.match(text(refused.html), new RegExp(`Too many new replies came from this connection or this sign-in today, so this one wasn’t saved\\. Please try again tomorrow, or get in touch with .* at ${CONTACT.replace('.', '\\.')} ?\\.`));
});

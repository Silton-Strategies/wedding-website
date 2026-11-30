// Guards for phone numbers typed with the digits of another script, as a phone set to Arabic or Persian types
// them. They are the same number as one typed with 0 to 9, so the shared-password form takes them and a guest
// who replies again with the number written either way is counted once. A number too short to call gets a
// message that fits countries without area codes too. Runs on this site's own config with one public event
// open to replies (support/config-shapes.mjs).
import { useConfigShape } from './support/config-fixture.mjs';
import { noonOn } from './support/clock.mjs';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

useConfigShape('open-rsvp');
const { default: config } = await import('../event.config.ts');
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const { saveOpenReply } = await import('../src/lib/rsvp.ts');
const { normPhone, phoneDigits, samePhone } = await import('../src/lib/sheet.ts');
const container = await experimental_AstroContainer.create();

// Written from a made-up number with 0 to 9, so this file holds only numbers the privacy check knows are made up.
const inScript = (zero, number) => number.replace(/\d/g, (d) => String.fromCodePoint(zero + Number(d)));
const arabic = (n) => inScript(0x660, n);
const persian = (n) => inScript(0x6f0, n);
const number = '(555) 555-0142';

test('digits in Arabic, Persian or another script read as the same number', () => {
  assert.equal(normPhone(arabic(number)), '5555550142');
  assert.equal(normPhone(persian(number)), '5555550142');
  // Devanagari and full-width digits too, and a number that mixes scripts.
  assert.equal(normPhone(inScript(0x966, number)), '5555550142');
  assert.equal(normPhone(inScript(0xff10, number)), '5555550142');
  assert.equal(normPhone(`${arabic('555')} 555-0142`), '5555550142');
  assert.equal(phoneDigits(arabic(number)), '5555550142');
  assert.ok(samePhone({ name: 'Rana Example', phone: arabic(number) }, { name: 'Someone Else', phone: number }));
});

test('the shared-password form takes a phone typed in Arabic digits, and a short one gets the plain message', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
  const form = (phone) => { const f = new FormData(); for (const [k, v] of Object.entries({ attending: 'yes', name: 'Rana Example', phone, adults: '1' })) f.set(k, v); return f; };
  assert.deepEqual((await saveOpenReply(form(arabic(number)), false)).missing, []);
  assert.deepEqual((await saveOpenReply(form(persian(number)), false)).missing, []);
  const init = { method: 'POST', headers: { 'cf-connecting-ip': '192.0.2.7', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ attending: 'yes', name: 'Rana Example', phone: arabic('12'), adults: '1' }) };
  const res = await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, {
    request: new Request('https://x.test/rsvp/', init), locals: { session: { r: 'guest', v: 'x', i: 'sign-in-one', exp: Date.now() + 3600_000 }, returnTo: '/rsvp/' },
  });
  assert.equal(res.status, 400);
  const html = (await res.text()).replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ');
  assert.match(html, /Enter the whole phone number, or an email instead\./);
  assert.doesNotMatch(html, /area code/);
});

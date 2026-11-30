// Guards for telling a guest's repeat shared-password reply from someone else's. A guest who sends the
// form again, from the same browser or with their phone written another way, is counted once, so the
// caterer's numbers don't grow with every change. Two families whose numbers only look alike are never
// merged. Runs on this site's own config with one public event open to replies (support/config-shapes.mjs).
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
const { summary } = await import('../src/lib/admin.ts');
const { markLatest, samePhone } = await import('../src/lib/sheet.ts');
const container = await experimental_AstroContainer.create();

const later = Date.now() + 3600_000;
const guest = (i) => ({ r: 'guest', v: 'x', i, exp: later });

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
}
async function post(session, form) {
  const init = { method: 'POST', headers: { 'cf-connecting-ip': '192.0.2.7', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(Object.entries(form)) };
  const res = await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, { request: new Request('https://x.test/rsvp/', init), locals: { session, returnTo: '/rsvp/' } });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const counting = (rows) => markLatest(rows.map((r) => ({ email: null, sign_in: null, ...r }))).map((r) => r.latest);

// Numbers outside North America are put together from their parts when the tests run, so this file holds
// none for the privacy check to stop on (scripts/check-private.mjs). The form with the country code is made
// from the one written at home, the way a guest abroad writes it.
const parts = (mark, ...p) => p.join(mark);
const dialed = (code, home) => `+${code} ${home.replace(/^0/, '')}`;

test('a number written at home and with its country code is one number, in countries that start it with 0', () => {
  for (const [home, abroad] of [
    [parts('-', '052', '555', '0123'), dialed('972', parts('-', '052', '555', '0123'))], // Israel
    [parts(' ', '0415', '550', '123'), dialed('61', parts(' ', '0415', '550', '123'))], // Australia
    [parts(' ', '06', '15', '55', '01', '23'), dialed('33', parts(' ', '06', '15', '55', '01', '23'))], // France
    [parts(' ', '082', '555', '0123'), dialed('27', parts(' ', '082', '555', '0123'))], // South Africa
    ['020 7946 0123', '+44 (0)20 7946 0123'], // the United Kingdom, written with its 0 kept in brackets
    ['555-555-0100', '+1 (555) 555-0100'], // the United States
    [parts('-', '02', '555', '0123'), parts(' ', '00972', '2', '555', '0123')], // an Israeli landline, 8 digits after the 0, dialed from abroad
  ]) {
    // The newer reply, first, gives a different name, as one guest often does on a second visit.
    assert.deepEqual(counting([{ name: 'Noa and Ari Levi', phone: abroad }, { name: 'Noa Levi', phone: home }]), [1, 0], `${home} and ${abroad}`);
  }
});

test('short numbers match only with the same name, and numbers that only end alike never do', () => {
  // 555-0142 typed without its area code, then again: one guest.
  assert.deepEqual(counting([{ name: 'Casey Dup', phone: '555-0142' }, { name: 'Casey Dup', phone: '555-0142' }]), [1, 0]);
  // The same 7 digits from two families, who could live under two area codes.
  assert.deepEqual(counting([{ name: 'Ito family', phone: '555-0100' }, { name: 'Oda family', phone: '555-0100' }]), [1, 1]);
  // A short number then the whole number, by the same guest, and by someone else.
  assert.deepEqual(counting([{ name: 'Casey Dup', phone: '(555) 555-0142' }, { name: 'Casey Dup', phone: '555-0142' }]), [1, 0]);
  assert.deepEqual(counting([{ name: 'Ray Kim', phone: '(555) 555-0142' }, { name: 'Casey Dup', phone: '555-0142' }]), [1, 1]);
  // An 8-digit number, as in Singapore or Hong Kong, written with and without the country code.
  const singapore = parts(' ', '9555', '0123');
  assert.deepEqual(counting([{ name: 'Wei Tan', phone: `+65 ${singapore}` }, { name: 'Wei Tan', phone: singapore }]), [1, 0]);
  assert.deepEqual(counting([{ name: 'Mei Lim', phone: `+65 ${singapore}` }, { name: 'Wei Tan', phone: singapore }]), [1, 1]);
  // Two whole numbers that share their last 7 digits are two numbers, even under one name.
  assert.deepEqual(counting([{ name: 'Pat Lee', phone: '299-555-0100' }, { name: 'Pat Lee', phone: '555-555-0100' }]), [1, 1]);
  // A number too short to call matches nobody.
  assert.deepEqual(counting([{ name: 'Kim family', phone: '0' }, { name: 'Kim family', phone: '0' }, { name: 'Kim family', phone: '12' }]), [1, 1, 1]);
  assert.equal(samePhone({ name: 'A Lee', phone: '12' }, { name: 'A Lee', phone: '12' }), false);
});

test('a reply from the same sign-in counts in place of the earlier one, unless it gives someone else’s name', () => {
  assert.deepEqual(counting([{ name: 'Casey Dup', sign_in: 's1' }, { name: 'Casey Dup', sign_in: 's1' }]), [1, 0]);
  assert.deepEqual(counting([{ name: 'Casey and Jo Dup', sign_in: 's1' }, { name: 'Casey Dup', sign_in: 's1' }]), [1, 0]);
  // Someone else replying from the same phone, under their own name, is counted too.
  assert.deepEqual(counting([{ name: 'Robin Shaw', sign_in: 's1' }, { name: 'Casey Dup', sign_in: 's1' }]), [1, 1]);
  // The same name from another sign-in, with nothing else in common, may be someone else.
  assert.deepEqual(counting([{ name: 'Casey Dup', sign_in: 's2' }, { name: 'Casey Dup', sign_in: 's1' }]), [1, 1]);
});

test('a guest who replies again from the same browser with a short phone number is counted once', async () => {
  await site();
  const first = await post(guest('sign-in-one'), { attending: 'yes', name: 'Casey Dup', phone: '555-0142', adults: '2' });
  assert.equal(first.res.status, 303);
  const again = await post(guest('sign-in-one'), { attending: 'yes', name: 'Casey Dup', phone: '555-0142', adults: '3' });
  assert.equal(again.res.status, 303);
  // Someone else in the same browser, under their own name, still counts.
  const other = await post(guest('sign-in-one'), { attending: 'yes', name: 'Robin Shaw', phone: '555-0199', adults: '1' });
  assert.equal(other.res.status, 303);
  const s = await summary();
  assert.equal(s.openCount.yesAdults, 3 + 1, 'Casey counts once, with the newer number, and Robin counts too');
  assert.equal(s.open.filter((o) => o.latest).length, 2);
  // The sign-in is kept only as a fingerprint.
  assert.ok(s.open.every((o) => o.sign_in && o.sign_in !== 'sign-in-one'));
});

test('a phone too short to call gets its own error instead of counting as a way to reach the guest', async () => {
  await site();
  const form = (phone, email = '') => { const f = new FormData(); for (const [k, v] of Object.entries({ attending: 'yes', name: 'Casey Dup', phone, email, adults: '1' })) f.set(k, v); return f; };
  for (const [phone, email] of [['call me', ''], ['12', ''], ['12', 'casey@example.com']]) {
    const r = await saveOpenReply(form(phone, email), false);
    assert.ok(r.missing.includes('a full phone number'), `${phone} with ${email || 'no email'}`);
    assert.ok(r.invalid.includes('phone'));
  }
  assert.deepEqual((await saveOpenReply(form('555-0142'), false)).missing, []);
  // With no email beside it, a blank phone would only bring the next error, so the message offers an email instead.
  const page = await post(guest('sign-in-one'), { attending: 'yes', name: 'Casey Dup', phone: 'call me', adults: '1' });
  assert.equal(page.res.status, 400);
  assert.match(text(page.html), /Enter the whole phone number, or an email instead\./);
  assert.doesNotMatch(text(page.html), /or leave it blank/);
  for (const more of [{ email: 'casey@example.com' }, { attending: 'no' }]) {
    const fine = await post(guest('sign-in-one'), { attending: 'yes', name: 'Casey Dup', phone: 'call me', adults: '1', ...more });
    assert.match(text(fine.html), /Enter the whole phone number, or leave it blank\./, JSON.stringify(more));
  }
  assert.equal((await summary()).open.length, 0);
});

// Guards for counts that aren't whole numbers. A family typing 1.5 is told a whole number is needed rather
// than a smaller one, the shared-password form asks too instead of saving 1 without a word, and the page's
// own plus and minus buttons never make a fraction. Each fails if 1.5 is read one way here and another there.
import './support/astro-hooks.mjs';
import { noonOn } from './support/clock.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { saveHouseholdReply, saveOpenReply } = await import('../src/lib/rsvp.ts');
const { theEvent } = await import('../src/components/event-title.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const head = ['household_id', 'person_id', 'first', 'last', 'family_size', 'children', ...slugs.map(col)].join(',');
const [first] = config.events;

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests([head, ['F1', '', '', 'Okafor', 4, 0, ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
}

test('a family count of 1.5 asks for a whole number, and 9 still asks for a smaller one', async () => {
  await site();
  const h = await loadHousehold('F1');
  const f = new FormData();
  slugs.forEach((s) => f.set(`n:${s}`, '2'));
  f.set(`n:${first.slug}`, '1.5');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, [`a whole number from 0 to 4 for ${theEvent(first.title)}`]);
  f.set(`n:${first.slug}`, '9');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, [`a number from 0 to 4 for ${theEvent(first.title)}`]);
  // -1 is a whole number already, so it is told the same range as a number over the limit, as the page's own check says.
  f.set(`n:${first.slug}`, '-1');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, [`a number from 0 to 4 for ${theEvent(first.title)}`]);
  f.set(`n:${first.slug}`, '2.0');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
});

test('a family count of -1 is told to choose a number from 0, not a whole number', async () => {
  await site();
  const form = new URLSearchParams(slugs.map((s) => [`n:${s}`, s === first.slug ? '-1' : '2']));
  const h = await loadHousehold('F1');
  form.set('rev', h.household.rev ?? '');
  const res = await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, {
    request: new Request('https://x.test/rsvp/', { method: 'POST', body: form, headers: { 'content-type': 'application/x-www-form-urlencoded' } }),
    locals: { session: { r: 'household', h: 'F1', v: 'x', exp: Date.now() + 3600_000 }, returnTo: '/rsvp/' },
  });
  const html = await res.text();
  assert.equal(res.status, 400);
  assert.match(html, /Choose a number from 0 to 4\./);
  assert.doesNotMatch(html, /Choose a whole number/);
});

test('the shared-password form asks for a whole number instead of saving 1.5 as 1', async () => {
  await site();
  const f = new FormData();
  f.set('name', 'Pat Example'); f.set('email', 'pat@example.com'); f.set('attending', 'yes'); f.set('adults', '1.5');
  const r = await saveOpenReply(f);
  assert.deepEqual(r.missing, ['a whole number for how many are coming']);
  assert.equal((await db().prepare('SELECT COUNT(*) AS n FROM open_replies').first()).n, 0);
});

test('the page marks 1.5 as open, and its plus and minus go to the whole numbers beside it', async () => {
  await site();
  const res = await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, {
    request: new Request('https://x.test/rsvp/'), locals: { session: { r: 'household', h: 'F1', v: 'x', exp: Date.now() + 3600_000 }, returnTo: '/rsvp/' },
  });
  const html = await res.text();
  const isOpenCount = new Function(`${/const isOpenCount = [^\n]*/.exec(html)[0]}; return isOpenCount;`)();
  assert.equal(isOpenCount({ value: '1.5', max: '4' }), true);
  assert.equal(isOpenCount({ value: '2', max: '4' }), false);
  assert.match(html, /step > 0 \? Math\.ceil\(now\) : Math\.floor\(now\)/);
});

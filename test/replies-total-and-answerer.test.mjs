// Guards for what hosts and households read about who is coming. The Replies page's big number is the one a
// host gives the caterer, so it must count shared-password yeses too. Siblings invited without a parent
// must not be asked which child is answering. A household's guest-name hint speaks about that person's
// guest, not "your guest". Runs on this site's own config with one public event open to replies
// (support/config-shapes.mjs).
import { useConfigShape } from './support/config-fixture.mjs';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import { holdClock, noonOn } from './support/clock.mjs';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { GUEST } from './support/passwords.mjs';

useConfigShape('open-rsvp');
const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema, setSetting, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { saveOpenReply, saveHouseholdReply } = await import('../src/lib/rsvp.ts');

holdClock();
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const container = await experimental_AstroContainer.create();
const slugs = config.events.map((e) => e.slug);
const openEvent = config.events.find((e) => e.public && e.openRsvp);
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const row = (...cells) => [...cells, ...slugs.map(() => 'Y')].join(',');
const later = Date.now() + 3600_000;
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const render = async (name, session, path) => text(await (await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, {
  request: new Request(`https://x.test${path}`), locals: { session, returnTo: path },
})).text());

async function site(rows) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
  await setSetting('rsvp_closed', '0');
  await importGuests([header, ...rows].join('\n'), 'https://x.test');
}

test('the big number for the event open to the shared password counts its yeses, and names both parts', async () => {
  await site([row('H1', 'H1-1', 'Ann', 'Tester', 'adult', 0)]);
  const h = await loadHousehold('H1');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', 'H1-1');
  for (const s of slugs) f.set(`a:H1-1:${s}`, 'yes');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
  const open = new FormData();
  for (const [k, v] of Object.entries({ attending: 'yes', name: 'Pat Lee', email: 'pat@example.com', adults: '2' })) open.set(k, v);
  assert.equal((await saveOpenReply(open)).created, true);
  const page = await render('admin/index', { r: 'admin', v: 'x', exp: later }, '/admin/');
  const box = new RegExp(`${openEvent.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} 3 coming in all: 1 from the guest list and 2 with the shared password`);
  assert.match(page, box);
});

test('siblings invited without a parent are not asked which child is answering', async () => {
  await site([row('K1', 'K1-1', 'Ada', 'Lyle', 'child', 0), row('K1', 'K1-2', 'Bo', 'Lyle', 'child', 0)]);
  const page = await render('rsvp', { r: 'household', h: 'K1', v: 'x', exp: later }, '/rsvp/');
  assert.doesNotMatch(page, /Who is answering\?/);
});

test('a household with two adults is still asked who is answering', async () => {
  await site([row('H2', 'H2-1', 'Pat', 'Tester', 'adult', 0), row('H2', 'H2-2', 'Robin', 'Tester', 'adult', 0)]);
  const page = await render('rsvp', { r: 'household', h: 'H2', v: 'x', exp: later }, '/rsvp/');
  assert.match(page, /Who is answering\?/);
});

test('a household’s guest-name hint talks about that person’s guest, not the reader’s', async () => {
  await site([row('H3', 'H3-1', 'Nell', 'Tester', 'adult', 1), row('H3', 'H3-2', 'Robin', 'Tester', 'adult', 0)]);
  const page = await render('rsvp', { r: 'household', h: 'H3', v: 'x', exp: later }, '/rsvp/');
  assert.match(page, /we’ll still count this guest/);
  assert.doesNotMatch(page, /still count your guest/);
});

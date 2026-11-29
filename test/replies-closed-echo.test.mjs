// Guards for a reply sent after replies closed. Nothing is saved, so the page shows the guest what they sent,
// answers and note, as plain text to copy into a message to the hosts instead of losing what they typed.
// Runs on this site's own config with one public event open to replies (support/config-shapes.mjs).
import { register } from 'node:module';
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

register('./support/config-fixture.mjs', import.meta.url, { data: { shape: 'open-rsvp' } });
const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema, setSetting, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const openEvent = config.events.find((e) => e.public && e.openRsvp);
const later = Date.now() + 3600_000;
// A title as it reads in text() below, ready to go in a regular expression.
const esc = (s) => s.replace(/'/g, '’').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: 'paper lantern garden' };
  await ensureSchema();
}
async function send(session, form) {
  const init = { method: 'POST', headers: { 'cf-connecting-ip': '192.0.2.7', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(Object.entries(form)) };
  const res = await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, { request: new Request('https://x.test/rsvp/', init), locals: { session, returnTo: '/rsvp/' } });
  return { res, page: text(await res.text()) };
}

test('a household that sends its reply after replies closed sees its answers and note to copy', async () => {
  await site();
  const head = ['household_id', 'person_id', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
  await importGuests([head, ['H1', 'H1-1', 'Pat', 'Tester', ...slugs.map(() => 'Y')].join(','), ['H1', 'H1-2', 'Sam', 'Tester', ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const h = await loadHousehold('H1');
  await setSetting('rsvp_closed', '1');
  const form = { rev: h.household.rev ?? '', by: 'H1-1', access: 'yes', access_detail: 'Sam has a nut allergy', note: 'We can bring the cake' };
  for (const s of slugs) { form[`a:H1-1:${s}`] = 'yes'; form[`a:H1-2:${s}`] = 'no'; }
  const { res, page } = await send({ r: 'household', h: 'H1', v: 'x', exp: later }, form);
  assert.equal(res.status, 409);
  assert.match(page, /Replies closed before you sent this, so your reply wasn’t saved/);
  assert.match(page, /What you sent It wasn’t saved, so here it is to copy into a message to us\./);
  assert.match(page, new RegExp(`Pat, ${esc(config.events[0].title)}: Yes`));
  assert.match(page, new RegExp(`Sam, ${esc(config.events[0].title)}: No`));
  assert.match(page, /Dietary or accessibility need: Sam has a nut allergy/);
  assert.match(page, /Your note: We can bring the cake/);
});

test('a shared-password guest who sends the form after replies closed sees what they sent', { skip: !openEvent && 'this config takes no shared-password replies' }, async () => {
  await site();
  await setSetting('rsvp_closed', '1');
  const { res, page } = await send({ r: 'guest', v: 'x', i: 'sign-in-one', exp: later }, { attending: 'yes', name: 'Robin Example', email: 'robin@example.com', adults: '2', note: 'See you soon' });
  assert.equal(res.status, 409);
  assert.match(page, /your reply wasn’t saved/);
  assert.match(page, new RegExp(`${esc(openEvent.title)}: Yes, 2 (adults|people)`));
  assert.match(page, /Name: Robin Example/);
  assert.match(page, /Email: robin@example\.com/);
  assert.match(page, /Your note: See you soon/);
});

test('a page opened after replies closed shows no echo of a reply nobody sent', async () => {
  await site();
  await setSetting('rsvp_closed', '1');
  const res = await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, { request: new Request('https://x.test/rsvp/'), locals: { session: { r: 'guest', v: 'x', i: 'sign-in-one', exp: later }, returnTo: '/rsvp/' } });
  assert.doesNotMatch(text(await res.text()), /What you sent/);
});

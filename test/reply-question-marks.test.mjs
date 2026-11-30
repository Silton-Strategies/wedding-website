// Guards for how a household's reply form reads before anything is sent. A required radio button reads
// as an invalid entry to a screen reader before the guest touches it, so each Yes or No question is marked
// required on its group, and invalid only once it's flagged. A household with one adult isn't asked
// "Who is answering?" with only one choice. Fails if either comes back.
import './support/astro-hooks.mjs';
import { noonOn } from './support/clock.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
// The reply form is gone once the events are over, and a host's own tests run on any day, so these run the
// day before the reply-by date, while it is open.
const beforeReplyBy = noonOn(config.rsvpBy, -1) + 3 * 60_000;
Date.now = () => beforeReplyBy;
globalThis[Symbol.for('test.clock')] = () => Date.now();
const { ensureSchema } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const row = (...cells) => [...cells, ...slugs.map(() => 'Y')].join(',');
const later = Date.now() + 3600_000;

async function page(h, form) {
  const init = { method: form ? 'POST' : 'GET', headers: { 'cf-connecting-ip': '192.0.2.7' } };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, { request: new Request('https://x.test/rsvp/', init), locals: { session: { r: 'household', h, v: 'x', exp: later }, returnTo: '/rsvp/' } });
  return res.text();
}

test('Yes or No questions are required on their group, and none reads as invalid before a send', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests([header, row('H1', 'H1-1', 'Ann', 'Lee', 'adult'), row('H1', 'H1-2', 'Cy', 'Lee', 'adult')].join('\n'), 'https://x.test');
  const html = await page('H1');
  assert.doesNotMatch(html, /<input type="radio"[^>]*\brequired\b/, 'no radio button is required by itself');
  assert.doesNotMatch(html, /aria-invalid="true"/, 'nothing reads as invalid on a fresh page');
  for (const id of ['H1-1', 'H1-2']) {
    for (const s of slugs) {
      const group = new RegExp(`<fieldset[^>]*id="f-a-${id}-${s.replace(/[^a-z0-9]+/gi, '-')}"[^>]*>`).exec(html)?.[0];
      assert.ok(group, `${id} for ${s} has its question`);
      assert.match(group, /role="radiogroup"/);
      assert.match(group, /aria-required="true"/);
    }
  }
  // A send with nothing answered marks the open questions invalid, from the server alone.
  assert.match(await page('H1', { rev: '' }), /<fieldset[^>]*aria-invalid="true"/);
});

test('a household with one adult sends that adult as the one answering, without asking', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests([header, row('H1', 'H1-1', 'Sam', 'Rivera', 'adult'), row('H1', 'H1-2', 'Lee', 'Rivera', 'child')].join('\n'), 'https://x.test');
  const html = await page('H1');
  assert.match(html, /<input type="hidden" name="by" value="H1-1"/);
  assert.doesNotMatch(html, /Who is answering\?/);
});

// Guards for a household that comes back to its RSVP page after replying. The page says they already
// replied, and who changed it last, and "Who is answering?" is left for whoever is filling it in now, so a
// change isn't credited to the last person who answered. Fails if the page reads like a first reply again.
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
const { ensureSchema, setSetting, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const rows = [['H1', 'H1-1', 'Pat', 'Tester'], ['H1', 'H1-2', 'Robin', 'Tester']].map((r) => [...r, ...slugs.map(() => 'Y')].join(','));
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const page = async () => (await container.renderToResponse((await import('../src/pages/rsvp.astro')).default, {
  request: new Request('https://x.test/rsvp/'), locals: { session: { r: 'household', h: 'H1', v: 'x', exp: Date.now() + 3600_000 }, returnTo: '/rsvp/' },
})).text();

test('a household that replied is told so above the form, and nobody is chosen as answering', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests([head, ...rows].join('\n'), 'https://x.test');
  await setSetting('rsvp_closed', '0');
  const fresh = await page();
  assert.doesNotMatch(text(fresh), /replied on|You replied|Your household replied/);
  const h = await loadHousehold('H1');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', 'H1-1');
  for (const p of h.people) for (const s of slugs) f.set(`a:${p.id}:${s}`, 'yes');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
  const back = await page();
  assert.match(text(back), /Your household replied on \w+ \d+, last changed by Pat\. To change it, say who is answering/);
  assert.doesNotMatch(text(back), /Please reply by/);
  assert.doesNotMatch(back, /name="by" value="H1-\d" checked/);
});

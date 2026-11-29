// Guards for how a household named in the plural, like "The Cohens", is greeted on its home page. It keeps
// its "the" ("Welcome, the Cohens"), as a household name does, while a family name still drops it
// ("Welcome, Lee family"). Fails if "Welcome, Cohens" comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { default: config } = await import('../event.config.ts');
const { ensureSchema } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { greetingName } = await import('../src/lib/rsvp.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const later = Date.now() + 3600_000;
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('a plural family name keeps its “the”, and family and household names read as before', async () => {
  assert.equal(greetingName('The Cohens'), 'the Cohens');
  assert.equal(greetingName('the Riveras'), 'the Riveras');
  assert.equal(greetingName('The Lee family'), 'Lee family');
  assert.equal(greetingName('The Park and Ellis families'), 'Park and Ellis families');
  assert.equal(greetingName('The Park household'), 'the Park household');
  assert.equal(greetingName('Cohens'), 'Cohens');
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const rows = ['Ana', 'Ben', 'Cleo'].map((f, i) => ['H1', `H1-${i + 1}`, 'The Cohens', f, 'Cohen', 'adult', ...slugs.map(() => 'Y')].join(','));
  await importGuests([header, ...rows].join('\n'), 'https://x.test');
  const res = await container.renderToResponse((await import('../src/pages/index.astro')).default, {
    request: new Request('https://x.test/', { headers: { 'cf-connecting-ip': '192.0.2.9' } }),
    locals: { session: { r: 'household', h: 'H1', v: 'x', exp: later }, returnTo: '/' },
  });
  assert.match(text(await res.text()), /Welcome, the Cohens/);
});

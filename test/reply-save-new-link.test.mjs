// Guards for the day's cap on one household's reply saves. Someone holding a forwarded personal link can use
// it up, and the hosts are told to make a New link then, so New link starts the count fresh and the family
// with the new link can reply the same day. Fails if the old link's saves still hold the new one back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdClock } from './support/clock.mjs';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema } = await import('../src/lib/db.ts');
const { importGuests, newLink } = await import('../src/lib/admin.ts');
const auth = await import('../src/lib/auth.ts');

// The cap counts by UTC day, so the clock holds still through this file (support/clock.mjs).
holdClock();
const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const sheet = (...ids) => [head, ...ids.map((h) => [h, `${h}-1`, 'Pat', 'Tester', ...slugs.map(() => 'Y')].join(','))].join('\n');

test('New link starts a household’s reply saves fresh, and leaves other households’ counts alone', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests(sheet('H1', 'H2'), 'https://x.test');
  for (const id of ['H1', 'H2']) {
    for (let i = 0; i < auth.REPLY_SAVES_PER_DAY; i++) assert.equal(await auth.takeReplySave(id), true);
    assert.equal(await auth.takeReplySave(id), false, `${id} has used the day’s saves`);
  }
  assert.ok(await newLink('H1', 'https://x.test'));
  assert.equal(await auth.takeReplySave('H1'), true, 'the family with the new link can save');
  assert.equal(await auth.takeReplySave('H2'), false);
  // A New link for a household that isn't invited makes no link, and so starts nothing fresh.
  assert.equal(await newLink('H9', 'https://x.test'), null);
});

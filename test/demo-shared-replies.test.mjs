// The demo's Replies page should show only the kinds of replies the site can get. On a site where no event
// takes replies from the shared guest password, the demo used to list made-up shared-password replies, so a
// host trying it would think those guests could reply. Runs on this site's own config with every event's
// openRsvp off (support/config-shapes.mjs). It fails if the demo seeds such replies there again.
import { useConfigShape } from './support/config-fixture.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { DEMO_SKIP } from './support/sample-shape.mjs';

useConfigShape('no-open-rsvp');
const { openRsvpEvent } = await import('../src/lib/config.ts');
const { ensureSchema, db, getSetting } = await import('../src/lib/db.ts');

test('the demo adds no shared-password replies when no event takes them', { skip: DEMO_SKIP }, async () => {
  assert.equal(openRsvpEvent, undefined);
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'true' };
  await ensureSchema();
  assert.equal(await getSetting('demo_seeded'), '1', 'the demo seeded its guests');
  const row = await db().prepare('SELECT COUNT(*) AS n FROM open_replies').first();
  assert.equal(row.n, 0);
});

// Guards for the demo's Replies page. A household replies from its personal link, so a demo household that
// replied shows its link as opened. Fails if the seed shows a reply from a link nobody opened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

const { ensureSchema, db } = await import('../src/lib/db.ts');

test('every demo household with a reply has opened its link', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'true' };
  await ensureSchema();
  const { results } = await db().prepare('SELECT id FROM households WHERE coming IS NOT NULL AND opened_at IS NULL').all();
  assert.deepEqual(results, []);
});

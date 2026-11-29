// Guards for a local database used once to try the demo (DEMO_MODE "true" in .dev.vars) and then for the
// host's own event. The site refuses it, and its message must name the fix that works on a computer, not
// only the new Cloudflare database a live site needs. Fails if that fix goes missing from the message.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

register('./support/astro-hooks.mjs', import.meta.url);
const { ensureSchema } = await import('../src/lib/db.ts');

test('a local database that ran the demo names the local fix when the site switches to its event', async () => {
  const demo = fakeD1();
  globalThis.testEnv = { DB: demo, DEMO_MODE: 'true' };
  await ensureSchema();
  globalThis.testEnv = { DB: fakeD1(demo.sqlite), DEMO_MODE: 'false' };
  const err = await ensureSchema().then(() => null, (e) => e);
  assert.ok(err, 'the event site refuses the demo database');
  assert.match(err.message, /Make a new D1 database for your event/);
  assert.match(err.message, /local database on your own computer.*delete the \.wrangler\/state folder/);
  // Visitors see only the plain sentence, which names no folder or setting.
  assert.doesNotMatch(err.shown, /wrangler|DEMO_MODE/);
});

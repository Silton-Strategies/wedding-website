// Guards for a local database used once to try the demo (DEMO_MODE "true" in .dev.vars) and then for the
// host's own event. The site refuses it, and its message must name the fix that works on a computer, not
// only the new Cloudflare database a live site needs. Fails if that fix goes missing from the message.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { SAMPLE_SKIP } from './support/sample-shape.mjs';
import { demoDatabase } from './support/demo-database.mjs';

const { ensureSchema } = await import('../src/lib/db.ts');

test('a local database that ran the demo names the local fix when the site switches to its event', async () => {
  const demo = await demoDatabase();
  globalThis.testEnv = { DB: fakeD1(demo.sqlite), DEMO_MODE: 'false' };
  const err = await ensureSchema().then(() => null, (e) => e);
  assert.ok(err, 'the event site refuses the demo database');
  assert.match(err.message, /Make a new D1 database for your event/);
  assert.match(err.message, /local database on your own computer.*delete the \.wrangler\/state folder/);
  // Visitors see only the plain sentence, which names no folder or setting.
  assert.doesNotMatch(err.shown, /wrangler|DEMO_MODE/);
});

test('a local database that ran the event site names the local fix when demo mode is switched on', { skip: SAMPLE_SKIP }, async () => {
  // Turned on with an event's guests already saved, and with only the event's mark.
  for (const fill of [true, false]) {
    const real = fakeD1();
    globalThis.testEnv = { DB: real, DEMO_MODE: 'false' };
    await ensureSchema();
    if (fill) real.sqlite.exec("DELETE FROM settings WHERE key = 'purpose'; INSERT INTO households (id, name) VALUES ('H1', 'Test household')");
    globalThis.testEnv = { DB: fakeD1(real.sqlite), DEMO_MODE: 'true' };
    const err = await ensureSchema().then(() => null, (e) => e);
    assert.ok(err, 'demo mode refuses the event database');
    assert.match(err.message, /give the demo its own Worker and database/i);
    assert.match(err.message, /local site on your own computer, delete the \.wrangler\/state folder/);
    assert.doesNotMatch(err.shown, /wrangler|DEMO_MODE/);
  }
});

// Two sites must never share a guest list, even when Wrangler connects both to one database. These
// fail if a site opens a database another Worker's name is written in, or if the error page's
// sentence for it could name a site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './support/d1.mjs';
import { SAMPLE_SKIP } from './support/sample-shape.mjs';
import { readSiteName } from '../scripts/site-name.mjs';

const { ensureSchema, SITE_NAME, SiteSetupError } = await import('../src/lib/db.ts');
// Each copy of the kit has its own name, so the test compares with whatever this copy's wrangler.jsonc says.
const ownName = readSiteName(fileURLToPath(new URL('../', import.meta.url)));

async function site(env = {}) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', ...env };
  await ensureSchema();
  return globalThis.testEnv.DB;
}
const owner = (DB) => DB.sqlite.prepare("SELECT value FROM settings WHERE key = 'site_name'").get()?.value;

test('the Worker name comes from wrangler.jsonc', () => {
  assert.ok(ownName);
  assert.equal(SITE_NAME, ownName);
});

test('a new database is marked with the Worker name on first run', async () => {
  const DB = await site();
  assert.equal(owner(DB), SITE_NAME);
  // The same site opening it again, as a new version of the Worker would, is fine.
  globalThis.testEnv = { DB: fakeD1(DB.sqlite), DEMO_MODE: 'false' };
  await ensureSchema();
});

test('a site refuses a database that belongs to another Worker', async () => {
  const DB = await site();
  DB.sqlite.exec("UPDATE settings SET value = 'last-years-party' WHERE key = 'site_name'");
  globalThis.testEnv = { DB: fakeD1(DB.sqlite), DEMO_MODE: 'false' };
  const err = await ensureSchema().catch((e) => e);
  assert.ok(err instanceof SiteSetupError);
  assert.match(err.message, /belongs to the site "last-years-party"/);
  // What every visitor sees names no site.
  assert.ok(!err.shown.includes('last-years-party') && !err.shown.includes(SITE_NAME), err.shown);
  assert.match(err.shown, /belongs to another site/);
});

test('an older database with no owner yet gets this Worker as its owner', async () => {
  const DB = await site();
  DB.sqlite.exec("DELETE FROM settings WHERE key = 'site_name'");
  globalThis.testEnv = { DB: fakeD1(DB.sqlite), DEMO_MODE: 'false' };
  await ensureSchema();
  assert.equal(owner(DB), SITE_NAME);
});

test('demo and real mix-ups are setup errors with a plain sentence for the error page', { skip: SAMPLE_SKIP }, async () => {
  const DB = await site();
  globalThis.testEnv = { DB: fakeD1(DB.sqlite), DEMO_MODE: 'true' };
  const err = await ensureSchema().catch((e) => e);
  assert.ok(err instanceof SiteSetupError);
  assert.match(err.shown, /real event's database/);
});

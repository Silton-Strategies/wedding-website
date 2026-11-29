// Guards for how the site meets its database. A database that belongs to another site, or to the demo, is
// turned away before the site adds a single table to it. A database that stops answering ends the request
// with an error after a while, so the guest reaches the site's error page instead of a page that never loads.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fakeD1 } from './support/d1.mjs';

const { ensureSchema, db, SiteSetupError, SITE_NAME } = await import('../src/lib/db.ts');

const tables = (sqlite) => sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((t) => t.name);
function marked(rows) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  for (const [k, v] of rows) sqlite.prepare('INSERT INTO settings VALUES (?, ?)').run(k, v);
  return sqlite;
}

test('a database marked for the demo is turned away before any table is added to it', async () => {
  const sqlite = marked([['purpose', 'demo']]);
  globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
  await assert.rejects(ensureSchema(), (err) => err instanceof SiteSetupError && /made for demo mode/.test(err.message));
  assert.deepEqual(tables(sqlite), ['settings']);
});

test('a database another Worker first used is turned away before any table is added to it', async (t) => {
  if (!SITE_NAME) return t.skip('this copy has no Worker name in wrangler.jsonc, so there is nothing to compare');
  const sqlite = marked([['purpose', 'event'], ['site_name', `${SITE_NAME}-another`]]);
  globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
  await assert.rejects(ensureSchema(), (err) => err instanceof SiteSetupError && /belongs to the site/.test(err.message));
  assert.deepEqual(tables(sqlite), ['settings']);
});

test('a new, empty database still gets its tables and its marks', async () => {
  const sqlite = new DatabaseSync(':memory:');
  globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
  await ensureSchema();
  assert.ok(tables(sqlite).includes('households'));
  assert.equal(sqlite.prepare("SELECT value FROM settings WHERE key = 'purpose'").get().value, 'event');
});

test('a database call that never answers fails after ten seconds, and one that answers is unchanged', async (t) => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  assert.equal((await db().prepare('SELECT 1 AS one').first()).one, 1);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const DB = globalThis.testEnv.DB;
  const hung = new Promise(() => {});
  const prepare = DB.prepare.bind(DB);
  DB.prepare = (sql) => ({ ...prepare(sql), bind: () => ({ first: () => hung, run: () => hung, all: () => hung }), first: () => hung });
  const batch = DB.batch.bind(DB);
  DB.batch = () => hung;
  const calls = [
    db().prepare('SELECT value FROM settings WHERE key = ?').bind('purpose').first(),
    db().prepare('SELECT 1').first(),
    db().batch([db().prepare('SELECT 1')]),
  ];
  let done = 0;
  const settled = calls.map((p) => p.then(() => 'answered', (err) => err.message).finally(() => done++));
  t.mock.timers.tick(9_999);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(done, 0, 'a slow answer within the ten seconds is still waited for');
  t.mock.timers.tick(1);
  for (const r of await Promise.all(settled)) assert.match(r, /didn’t answer within 10 seconds/);
  DB.prepare = prepare;
  DB.batch = batch;
  mock.timers.reset();
});

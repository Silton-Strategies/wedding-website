// Every new copy of the Worker checks its database before its first page, and on the event day many start at
// once against the one database. These fail if a database that is already set up costs a new copy more than one
// trip to the database, or any write, before its first page, or if a database missing a part stops being fixed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fakeD1 } from './support/d1.mjs';

const { ensureSchema, SITE_NAME } = await import('../src/lib/db.ts');

/** The same database opened again, as a new copy of the Worker would, counting each trip to it and its statements. */
function counted(sqlite) {
  const DB = fakeD1(sqlite);
  const trips = [];
  const prepare = DB.prepare.bind(DB);
  DB.prepare = (sql) => {
    const wrap = (s) => ({
      ...s,
      bind: (...v) => wrap(s.bind(...v)),
      first: (c) => (trips.push([sql]), s.first(c)),
      all: () => (trips.push([sql]), s.all()),
      run: () => (trips.push([sql]), s.run()),
    });
    return wrap(prepare(sql));
  };
  const batch = DB.batch.bind(DB);
  DB.batch = (list) => (trips.push(list.map((s) => s.sql)), batch(list));
  return { DB, trips };
}

const writes = (trips) => trips.flat().filter((sql) => !/^\s*SELECT\b/i.test(sql));

test('a database that is already set up costs a new copy of the Worker one read before its first page', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  const first = counted(sqlite);
  globalThis.testEnv = { DB: first.DB, DEMO_MODE: 'false' };
  await ensureSchema();
  assert.ok(first.trips.length > 2, 'a new database gets the full setup');
  assert.ok(writes(first.trips).length > 0);

  const next = counted(sqlite);
  globalThis.testEnv = { DB: next.DB, DEMO_MODE: 'false' };
  await ensureSchema();
  assert.equal(next.trips.length, 1, JSON.stringify(next.trips));
  assert.deepEqual(writes(next.trips), []);
});

test('a database missing a part, or a mark, still gets the full setup and its checks', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
  await ensureSchema();

  // A table that is gone is made again.
  sqlite.exec('DROP TABLE attempts');
  const again = counted(sqlite);
  globalThis.testEnv = { DB: again.DB, DEMO_MODE: 'false' };
  await ensureSchema();
  assert.ok(sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = 'attempts'").get());
  assert.ok(sqlite.prepare("SELECT 1 FROM sqlite_master WHERE name = 'attempts_day'").get());

  // A database marked for the demo is still turned away.
  sqlite.exec("UPDATE settings SET value = 'demo' WHERE key = 'purpose'");
  globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
  await assert.rejects(ensureSchema(), /made for demo mode/);
  sqlite.exec("UPDATE settings SET value = 'event' WHERE key = 'purpose'");

  if (!SITE_NAME) return t.skip('this copy has no Worker name in wrangler.jsonc, so there is nothing to compare');
  // A database another Worker first used is turned away too.
  sqlite.exec(`UPDATE settings SET value = '${SITE_NAME}-another' WHERE key = 'site_name'`);
  globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
  await assert.rejects(ensureSchema(), /belongs to the site/);
});

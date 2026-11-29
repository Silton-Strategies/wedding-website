// Guards for opening a database made by an older copy of the kit, or left half made by a first request
// that stopped. Each one fails if a database like that can't be upgraded and used again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests } = await import('../src/lib/admin.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const sheet = ['household_id,person_id,first,last,' + slugs.map(col).join(','), `H1,H1-1,Ana,Tester,${slugs.map(() => 'Y').join(',')}`].join('\n');

// The tables as the kit's first release made them. Later releases added rev, then changed_by_id and needs_reconfirm.
const TABLES = {
  households: (extra) => `CREATE TABLE households (id TEXT PRIMARY KEY, name TEXT NOT NULL, code_hash TEXT UNIQUE, email TEXT, phone TEXT,
    grouping TEXT, status TEXT NOT NULL DEFAULT 'invited', coming INTEGER, access_note TEXT, note TEXT, changed_by TEXT, changed_at TEXT,
    opened_at TEXT, headcount INTEGER, is_test INTEGER NOT NULL DEFAULT 0, ${extra} created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  rest: [
    'CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    `CREATE TABLE people (id TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE, first TEXT NOT NULL,
      last TEXT NOT NULL DEFAULT '', is_child INTEGER NOT NULL DEFAULT 0, plus_ones INTEGER NOT NULL DEFAULT 0, plus_one_of TEXT,
      status TEXT NOT NULL DEFAULT 'invited', sort INTEGER NOT NULL DEFAULT 0)`,
    'CREATE TABLE invitations (person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, event TEXT NOT NULL, PRIMARY KEY (person_id, event))',
    `CREATE TABLE replies (person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE, event TEXT NOT NULL, attending INTEGER NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (person_id, event))`,
    `CREATE TABLE open_replies (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT, phone TEXT, attending INTEGER NOT NULL,
      adults INTEGER NOT NULL DEFAULT 0, children INTEGER NOT NULL DEFAULT 0, access_note TEXT, note TEXT, is_test INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    'CREATE TABLE attempts (bucket TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (bucket, day))',
  ],
};

function older(extra, version) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const s of TABLES.rest) sqlite.exec(s);
  sqlite.exec(TABLES.households(extra));
  sqlite.exec("INSERT INTO settings VALUES ('purpose', 'event')");
  if (version !== undefined) sqlite.exec(`INSERT INTO settings VALUES ('schema_version', '${version}')`);
  return sqlite;
}

/** Opens the database the way a new copy of the Worker would, then imports a guest and saves a reply. */
async function importAndReply(sqlite) {
  globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
  await ensureSchema();
  const preview = await importGuests(sheet, 'https://x.test', { preview: true });
  assert.deepEqual(preview.blockers, []);
  const done = await importGuests(sheet, 'https://x.test', { expectPlan: preview.plan });
  assert.equal(done.links.length, 1);
  const h = await loadHousehold('H1');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', 'H1-1');
  for (const s of slugs) f.set(`a:H1-1:${s}`, 'yes');
  await saveHouseholdReply(h.household, h.people, h.invitations, f);
  const columns = sqlite.prepare("SELECT name FROM pragma_table_info('households')").all().map((c) => c.name);
  for (const c of ['rev', 'changed_by_id', 'needs_reconfirm']) assert.ok(columns.includes(c), `households has ${c}`);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM replies WHERE attending = 1").get().n, slugs.length);
}

test('a database from the first release, with no rev column, upgrades and takes imports and replies', async () => {
  await importAndReply(older('', undefined));
});

test('a database with rev but without changed_by_id and needs_reconfirm upgrades too', async () => {
  await importAndReply(older('rev TEXT,', undefined));
});

test('a database whose version stamp says it is up to date but lacks a column still gets the column', async () => {
  // A stamp is only a record. A step that once ran with a column left out mustn't leave the site broken.
  await importAndReply(older('changed_by_id TEXT, needs_reconfirm INTEGER,', 1));
});

test('a first request that fails while making the tables leaves nothing half made, and the next request works', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  const first = fakeD1(sqlite);
  first.failBatchWith = /schema_version/;
  globalThis.testEnv = { DB: first, DEMO_MODE: 'false' };
  await assert.rejects(ensureSchema(), /simulated outage/);
  // Each new Worker instance opens the same database again.
  for (let i = 0; i < 2; i++) {
    globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
    await ensureSchema();
  }
  assert.match(sqlite.prepare("SELECT value FROM settings WHERE key = 'schema_version'").get().value, /^\d+$/);
  await importAndReply(sqlite);
});

test('tables made with every column but no version stamp, as an older first request could leave them, still open', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
  await ensureSchema();
  sqlite.exec("DELETE FROM settings WHERE key = 'schema_version'");
  for (let i = 0; i < 2; i++) {
    globalThis.testEnv = { DB: fakeD1(sqlite), DEMO_MODE: 'false' };
    await ensureSchema();
  }
  await importAndReply(sqlite);
});

test('an upgrade that stops after adding one column finishes the rest next time', async () => {
  const sqlite = older('', 0);
  const DB = fakeD1(sqlite);
  const prepare = DB.prepare.bind(DB);
  // The second ALTER fails once, the way a dropped connection would stop it.
  let alters = 0;
  DB.prepare = (sql) => {
    if (/^ALTER TABLE/.test(sql) && ++alters === 2) return { bind: () => ({}), run: async () => { throw new Error('D1_ERROR: simulated network drop'); } };
    return prepare(sql);
  };
  globalThis.testEnv = { DB, DEMO_MODE: 'false' };
  await assert.rejects(ensureSchema(), /network drop/);
  await importAndReply(sqlite);
});

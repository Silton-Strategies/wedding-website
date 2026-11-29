import { env } from './env';

/**
 * The guest list and replies live in Cloudflare D1, a small database that comes with the Worker.
 * The Worker makes its own tables the first time it runs, so a new database needs no setup.
 */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS households (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    code_hash TEXT UNIQUE,
    email TEXT, phone TEXT,
    grouping TEXT,
    status TEXT NOT NULL DEFAULT 'invited',
    coming INTEGER,
    access_note TEXT, note TEXT,
    changed_by TEXT, changed_at TEXT,
    opened_at TEXT,
    headcount INTEGER,
    is_test INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    first TEXT NOT NULL, last TEXT NOT NULL DEFAULT '',
    is_child INTEGER NOT NULL DEFAULT 0,
    plus_ones INTEGER NOT NULL DEFAULT 0,
    plus_one_of TEXT,
    status TEXT NOT NULL DEFAULT 'invited',
    sort INTEGER NOT NULL DEFAULT 0
  )`,
  // One row for each person and each event they are invited to. The events themselves live in event.config.ts.
  `CREATE TABLE IF NOT EXISTS invitations (
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    event TEXT NOT NULL,
    PRIMARY KEY (person_id, event)
  )`,
  `CREATE TABLE IF NOT EXISTS replies (
    person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    event TEXT NOT NULL,
    attending INTEGER NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (person_id, event)
  )`,
  `CREATE TABLE IF NOT EXISTS open_replies (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL, email TEXT, phone TEXT,
    attending INTEGER NOT NULL,
    adults INTEGER NOT NULL DEFAULT 0, children INTEGER NOT NULL DEFAULT 0,
    access_note TEXT, note TEXT,
    is_test INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS attempts (bucket TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (bucket, day))`,
  `CREATE INDEX IF NOT EXISTS people_household ON people(household_id)`,
];

/**
 * Changes to tables that already exist, such as a new column. CREATE TABLE IF NOT EXISTS never
 * changes a table that is already there, so a site set up with an older copy of the kit gets them
 * here. Add new steps at the end only, and never edit or remove one that has shipped.
 */
const UPGRADES: string[][] = [];

async function upgrade(): Promise<void> {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'schema_version'").first<{ value: string }>();
  const done = Number(row?.value ?? 0);
  for (let i = done; i < UPGRADES.length; i++) {
    await env.DB.batch([
      ...UPGRADES[i].map((sql) => env.DB.prepare(sql)),
      env.DB.prepare("INSERT INTO settings (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(i + 1)),
    ]);
  }
}

let ready: Promise<void> | undefined;

export function db(): D1Database {
  return env.DB;
}

/** Runs the schema once per Worker instance. Every statement is safe to run again. */
export function ensureSchema(): Promise<void> {
  ready ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).then(
    async () => {
      if (UPGRADES.length) await upgrade();
      if (env.DEMO_MODE === 'true') await (await import('../demo/seed')).seedDemo();
    },
  ).catch((err) => {
    ready = undefined;
    throw err;
  });
  return ready;
}

export async function getSetting(key: string): Promise<string | null> {
  const row = await db().prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string | null): Promise<void> {
  if (value === null || value === '') await db().prepare('DELETE FROM settings WHERE key = ?').bind(key).run();
  else await db().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, value).run();
}

export interface Household {
  id: string; name: string; email: string | null; phone: string | null; grouping: string | null; status: string;
  coming: number | null; access_note: string | null; note: string | null;
  changed_by: string | null; changed_at: string | null; opened_at: string | null; is_test: number;
  /** Set for a family listed without names: its people are numbered places, and it answers with a count. */
  headcount: number | null;
}

export interface Person {
  id: string; household_id: string; first: string; last: string; is_child: number;
  plus_ones: number; plus_one_of: string | null; status: string; sort: number;
}

export interface Reply { person_id: string; event: string; attending: number }
export interface Invitation { person_id: string; event: string }

export async function loadHousehold(id: string) {
  const d = db();
  const [h, p, i, r] = await d.batch([
    d.prepare("SELECT * FROM households WHERE id = ? AND status = 'invited'").bind(id),
    d.prepare("SELECT * FROM people WHERE household_id = ? AND status = 'invited' ORDER BY plus_one_of IS NOT NULL, sort, id").bind(id),
    d.prepare('SELECT i.person_id, i.event FROM invitations i JOIN people p ON p.id = i.person_id WHERE p.household_id = ?').bind(id),
    d.prepare('SELECT r.person_id, r.event, r.attending FROM replies r JOIN people p ON p.id = r.person_id WHERE p.household_id = ?').bind(id),
  ]);
  const household = (h.results as Household[])[0];
  if (!household) return null;
  return { household, people: p.results as Person[], invitations: i.results as Invitation[], replies: r.results as Reply[] };
}

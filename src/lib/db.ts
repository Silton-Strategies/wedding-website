import { env } from './env';
// Filled in from wrangler.jsonc when the site is built (scripts/site-name.mjs).
import siteName from 'virtual:site-name';

/**
 * Columns added to a table after the kit was first released. CREATE TABLE IF NOT EXISTS never changes a
 * table that is already there, so a site set up with an older copy of the kit gets them here. Each one is
 * added only when the table doesn't have it yet, so a database made by any older copy ends up the same, and
 * a step that stopped halfway is simply finished next time. Put each new column in SCHEMA too, and add it at
 * the end of this list.
 */
const ADDED_COLUMNS: { table: string; column: string; type: string }[] = [
  { table: 'households', column: 'rev', type: 'TEXT' },
  { table: 'households', column: 'changed_by_id', type: 'TEXT' },
  { table: 'households', column: 'needs_reconfirm', type: 'INTEGER' },
  { table: 'households', column: 'link_batch', type: 'TEXT' },
  { table: 'open_replies', column: 'sign_in', type: 'TEXT' },
  { table: 'open_replies', column: 'event', type: 'TEXT' },
];
/**
 * Indexes added after the first release, made with the upgrade below rather than in SCHEMA, so a database
 * that belongs to another site is never changed. A new database gets them the same way, on its first start.
 */
const ADDED_INDEXES: { name: string; sql: string }[] = [
  // Old sign-in counts are cleaned up by day. Without this, each cleanup reads every row of the table.
  { name: 'attempts_day', sql: 'CREATE INDEX IF NOT EXISTS attempts_day ON attempts(day)' },
];
/** Recorded in settings for anyone looking at the database. The column check below decides what an upgrade adds. */
const SCHEMA_VERSION = ADDED_COLUMNS.length;

/**
 * The guest list and replies live in Cloudflare D1, a small database that comes with the Worker.
 * The Worker makes its own tables the first time it runs, so a new database needs no setup.
 */
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  // Runs before households is made, so only a new database is stamped. It is in the same batch as the tables,
  // so a request that stops halfway leaves either everything or nothing, never tables without the stamp.
  `INSERT OR IGNORE INTO settings (key, value) SELECT 'schema_version', '${SCHEMA_VERSION}'
     WHERE NOT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'households')`,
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
    -- The id of the person who answered. changed_by keeps their first name for showing, but two people in
    -- one household can share a first name, so only the id says whose note and accommodations these are.
    changed_by_id TEXT,
    -- Set when an import cleared the note and accommodations because the person who wrote them left, so the
    -- household is asked to finish its reply again. Cleared by the household's next save.
    needs_reconfirm INTEGER,
    -- Which Apply on the Guest list page made the household's current link. An Apply that stopped before
    -- its page showed the links is noted in settings, so only the links it made are replaced.
    link_batch TEXT,
    opened_at TEXT,
    headcount INTEGER,
    is_test INTEGER NOT NULL DEFAULT 0,
    -- Changes with every saved reply, so a form opened before someone else's save can't quietly undo it.
    rev TEXT,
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
    -- A fingerprint of the shared-password sign-in the reply was sent from. A guest who sends the form again
    -- from the same browser under the same name is counted once, even with a phone number too short to match.
    sign_in TEXT,
    -- The slug of the event the reply was sent for, so moving openRsvp to another event doesn't move its answers.
    -- Empty for a reply saved before this was kept, which counts for whichever event takes them now.
    event TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS attempts (bucket TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (bucket, day))`,
  `CREATE INDEX IF NOT EXISTS people_household ON people(household_id)`,
];

/** The column names in a CREATE TABLE statement as SQLite keeps it, with any columns ALTER TABLE added since. */
function columnsIn(sql: string): Set<string> {
  // Comments in SCHEMA mention other columns by name, so they are left out first.
  const body = sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  return new Set([...body.matchAll(/(?:^|[(,])\s*["`[]?(\w+)/g)].map((m) => m[1].toLowerCase()));
}

async function missingColumns(): Promise<typeof ADDED_COLUMNS> {
  return (await missingParts()).columns;
}

type SchemaRow = { type: string; name: string; sql: string };
const SCHEMA_ROWS = "SELECT type, name, sql FROM sqlite_master WHERE type IN ('table', 'index')";

async function missingParts(): Promise<{ columns: typeof ADDED_COLUMNS; indexes: typeof ADDED_INDEXES }> {
  return partsMissing((await db().prepare(SCHEMA_ROWS).all<SchemaRow>()).results);
}

function partsMissing(results: SchemaRow[]): { columns: typeof ADDED_COLUMNS; indexes: typeof ADDED_INDEXES } {
  const tables = new Map(results.filter((t) => t.type === 'table').map((t) => [t.name, columnsIn(t.sql ?? '')]));
  const indexes = new Set(results.filter((t) => t.type === 'index').map((t) => t.name));
  return {
    columns: ADDED_COLUMNS.filter((c) => tables.has(c.table) && !tables.get(c.table)!.has(c.column)),
    indexes: ADDED_INDEXES.filter((x) => !indexes.has(x.name)),
  };
}

async function upgrade(): Promise<void> {
  const { columns: missing, indexes } = await missingParts();
  // IF NOT EXISTS, so two copies of the site waking at once can both run it.
  for (const x of indexes) await db().prepare(x.sql).run();
  for (const c of missing) {
    try {
      await db().prepare(`ALTER TABLE ${c.table} ADD COLUMN ${c.column} ${c.type}`).run();
    } catch (err) {
      // Two copies of the site can wake at once on an older database and both add the same column.
      // If the other copy added it first, this one's failure is harmless.
      if ((await missingColumns()).some((x) => x.table === c.table && x.column === c.column)) throw err;
    }
  }
  if (missing.length) {
    await db().prepare("INSERT INTO settings (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(SCHEMA_VERSION)).run();
  }
}

// Kept for each database binding, so a test that swaps in a fresh database starts over.
const ready = new WeakMap<D1Database, Promise<void>>();

/**
 * How long one database call may take. Cloudflare's database calls have no time limit of their own and wait
 * as long as the database is out of reach, so without this a guest's page would spin until Cloudflare gives
 * up on it, instead of showing the site's error page. A normal call takes a small part of a second, and a
 * long guest list's Apply is saved in parts that each get this long. A write that runs out of time may still be
 * saved afterwards, so its outcome is unknown, not failed.
 */
const DB_WAIT_MS = 10_000;
const waited = <T>(p: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The database didn’t answer within ${DB_WAIT_MS / 1000} seconds.`)), DB_WAIT_MS);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
};
/** The statement Cloudflare made, behind each one handed out, because a batch takes only its own statements. */
const own = new WeakMap<object, D1PreparedStatement>();
const timedStatement = (s: D1PreparedStatement): D1PreparedStatement => {
  const t = {
    bind: (...values: unknown[]) => timedStatement(s.bind(...values)),
    first: (column?: string) => waited(column === undefined ? s.first() : s.first(column)),
    all: () => waited(s.all()),
    run: () => waited(s.run()),
    raw: (options?: { columnNames?: boolean }) => waited(s.raw(options as { columnNames: true })),
  } as unknown as D1PreparedStatement;
  own.set(t, s);
  return t;
};
const timedDbs = new WeakMap<D1Database, D1Database>();
const timed = (DB: D1Database): D1Database => {
  let t = timedDbs.get(DB);
  if (!t) {
    t = {
      prepare: (sql: string) => timedStatement(DB.prepare(sql)),
      batch: (list: D1PreparedStatement[]) => waited(DB.batch(list.map((x) => own.get(x) ?? x))),
      exec: (sql: string) => waited(DB.exec(sql)),
    } as unknown as D1Database;
    timedDbs.set(DB, t);
  }
  return t;
};

export function db(): D1Database {
  return timed(env.DB);
}

/**
 * A mistake in how the site is connected to its database, found before anything is shown. `shown` is
 * the plain sentence the error page gives every visitor, so it names no site, guest or place. The full
 * message, with the names to fix, goes only to the Worker's logs.
 */
export class SiteSetupError extends Error {
  shown: string;
  constructor(message: string, shown: string) {
    super(message);
    this.name = 'SiteSetupError';
    this.shown = shown;
  }
}

/**
 * The Worker's name from wrangler.jsonc, read when the site is built. Cloudflare's GitHub deploys
 * refuse a build that would publish under another name (scripts/check-config.mjs), so this is the
 * name the site really runs as.
 */
export const SITE_NAME: string = siteName;

/**
 * Every database is marked the first time the site uses it: "demo" for demo mode, "event" for
 * a real event. The demo publishes its passwords and personal links, so a demo must never open a
 * real guest list, and a real site must never run on a database that still holds the demo's links.
 * The mark lives in the database itself, so a changed setting or a new version of the Worker can't
 * point the wrong kind of site at it.
 */
const wantedPurpose = () => (env.DEMO_MODE === 'true' ? 'demo' : 'event');
/** The error for a database marked for the other kind of site, or nothing when the mark is missing or right. */
function wrongPurpose(mark: string | undefined): SiteSetupError | null {
  const wanted = wantedPurpose();
  if (mark === undefined || mark === wanted) return null;
  return wanted === 'demo'
    ? new SiteSetupError('DEMO_MODE is "true", but this database belongs to a real event. Set DEMO_MODE to "false", or give the demo its own Worker and database. If this is the local site on your own computer, delete the .wrangler/state folder in the site\'s folder instead. It holds only what you tried on your own computer, which can include a guest list you imported there, never the guest list of your online site. The site makes a new, empty local database the next time it starts.',
      "This demo is connected to a real event's database, so it stopped before showing anything.")
    : new SiteSetupError('This database was made for demo mode, so its sample passwords and links would still open it. Make a new D1 database for your event and put its id in wrangler.jsonc. If this is the local database on your own computer, from trying the demo with DEMO_MODE set to "true", delete the .wrangler/state folder in the site\'s folder instead, and the site makes a new, empty local database the next time it starts.',
      "This site is connected to the demo's database, so it stopped before showing anything.");
}
/** The error for a database another Worker first used, or nothing when it is this site's or not marked yet. */
function wrongOwner(owner: string | undefined): SiteSetupError | null {
  if (!SITE_NAME || owner === undefined || owner === SITE_NAME) return null;
  return new SiteSetupError(`This database belongs to the site "${owner}", but this Worker is "${SITE_NAME}". Give this site its own D1 database and put its id in wrangler.jsonc. If you renamed the Worker on purpose and want to keep this guest list, see guides/01-setup.md, "If something goes wrong".`,
    'This site is connected to a database that belongs to another site, so it stopped before showing anything.');
}

/**
 * The same two checks, made only by reading, before the site adds any table. A database id pasted from
 * another site would otherwise get this site's empty tables before the checks turned it away.
 */
async function checkBeforeTables(): Promise<void> {
  const settings = await db().prepare("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'settings'").first<{ found: number }>();
  if (!settings) return;
  const { results } = await db().prepare("SELECT key, value FROM settings WHERE key IN ('purpose', 'site_name')").all<{ key: string; value: string }>();
  const mark = (key: string) => results.find((r) => r.key === key)?.value;
  const err = wrongPurpose(mark('purpose')) ?? wrongOwner(mark('site_name'));
  if (err) throw err;
}

async function checkPurpose(): Promise<void> {
  const wanted = wantedPurpose();
  const row = await db().prepare("SELECT value FROM settings WHERE key = 'purpose'").first<{ value: string }>();
  const wrong = wrongPurpose(row?.value);
  if (wrong) throw wrong;
  if (row) return;
  if (wanted === 'demo') {
    // A database with anything in it may already be someone's guest list, even without a purpose mark.
    const [a, b, c, d] = await db().batch([
      db().prepare('SELECT COUNT(*) AS n FROM households'),
      db().prepare('SELECT COUNT(*) AS n FROM open_replies'),
      db().prepare('SELECT COUNT(*) AS n FROM people'),
      db().prepare("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'address:%'"),
    ]);
    if ([a, b, c, d].some((r) => ((r.results[0] as { n: number })?.n ?? 0) > 0)) {
      throw new SiteSetupError('DEMO_MODE is "true", but this database already holds guests, replies or addresses. Give the demo its own Worker and database. If this is the local site on your own computer, delete the .wrangler/state folder in the site\'s folder instead. It holds only what you tried on your own computer, which can include a guest list you imported there, never the guest list of your online site. The site makes a new, empty local database the next time it starts.',
        'This demo is connected to a database that already holds guests, so it stopped before showing anything.');
    }
  }
  await db().prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('purpose', ?)").bind(wanted).run();
  // Two copies of the site starting at once could both get here, so read the mark back.
  const now = await db().prepare("SELECT value FROM settings WHERE key = 'purpose'").first<{ value: string }>();
  if (now?.value !== wanted) {
    throw new SiteSetupError('This database was just marked for a different kind of site. Check DEMO_MODE and the database id in wrangler.jsonc.',
      'This site is connected to a database that belongs to another site, so it stopped before showing anything.');
  }
}

/**
 * The database also keeps the name of the Worker that first used it. Wrangler connects a database by
 * its id, or by its name when there is no id, and never checks either against the site, so an id
 * copied from an earlier event or a reused sample name would otherwise reopen that event's guest list
 * and make its old personal links work here.
 */
async function checkOwner(): Promise<void> {
  if (!SITE_NAME) return;
  await db().prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('site_name', ?)").bind(SITE_NAME).run();
  const owner = await db().prepare("SELECT value FROM settings WHERE key = 'site_name'").first<{ value: string }>();
  const wrong = wrongOwner(owner?.value);
  if (wrong) throw wrong;
}

/** The tables and indexes SCHEMA makes. */
const SCHEMA_PARTS = SCHEMA.flatMap((s) => [...s.matchAll(/CREATE (?:TABLE|INDEX) IF NOT EXISTS (\w+)/g)].map((m) => m[1]));

/**
 * Whether the database is already this site's, with every table, column and index, found in one trip to it.
 * Every new copy of the Worker asks before its first page, and on the event day many start at once, each
 * waiting on the one database, so the full setup below, with its writes, runs only when something is missing.
 * Any doubt, like a mark that isn't there yet, leaves the answer to that full setup and its checks.
 */
async function alreadySetUp(): Promise<boolean> {
  let marks: { key: string; value: string }[];
  let rows: SchemaRow[];
  try {
    const [m, r] = await db().batch([
      db().prepare("SELECT key, value FROM settings WHERE key IN ('purpose', 'site_name')"),
      db().prepare(SCHEMA_ROWS),
    ]);
    marks = m.results as { key: string; value: string }[];
    rows = r.results as SchemaRow[];
  } catch (err) {
    // A new database has no settings table yet. Any other failure, like the database being out of reach, is
    // the request's own error, so it isn't waited on a second time.
    if (/no such table/i.test(String((err as Error)?.message))) return false;
    throw err;
  }
  const mark = (key: string) => marks.find((r) => r.key === key)?.value;
  if (mark('purpose') !== wantedPurpose()) return false;
  if (SITE_NAME && mark('site_name') !== SITE_NAME) return false;
  const names = new Set(rows.map((r) => r.name));
  if (!SCHEMA_PARTS.every((n) => names.has(n))) return false;
  const missing = partsMissing(rows);
  return !missing.columns.length && !missing.indexes.length;
}

/** Runs the schema once per Worker instance. Every statement is safe to run again. */
export function ensureSchema(): Promise<void> {
  const DB = env.DB;
  let p = ready.get(DB);
  if (!p) {
    // First of all, so a demo that holds a real event changes nothing and shows nothing.
    const demo = env.DEMO_MODE === 'true' ? import('../demo/seed').then((m) => { const no = m.demoRefusal(); if (no) throw no; }) : Promise.resolve();
    p = demo.then(alreadySetUp).then(async (ready) => {
      if (!ready) {
        await checkBeforeTables();
        await db().batch(SCHEMA.map((s) => db().prepare(s)));
        // Run again once the tables are there, because they also mark a new database as this site's.
        await checkPurpose();
        await checkOwner();
        // After the checks, so a database that belongs to another site is never changed.
        await upgrade();
      }
      if (env.DEMO_MODE === 'true') await (await import('../demo/seed')).seedDemo();
    }).catch((err) => {
      ready.delete(DB);
      throw err;
    });
    ready.set(DB, p);
  }
  return p;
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
  /** The person who last answered, when the reply was saved by a version of the site that keeps it. */
  changed_by_id: string | null;
  /** The Apply that made the household's current link, or null for a link made any other way. */
  link_batch?: string | null;
  /** 1 when an import cleared the household's note and accommodations and it should be asked for them again. */
  needs_reconfirm: number | null;
  /** Set for a family listed without names: its people are numbered places, and it answers with a count. */
  headcount: number | null;
  rev: string | null;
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

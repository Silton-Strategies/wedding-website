import { db, type Household, type Person } from './db';
import { randomToken, sha256 } from './auth';
import { site, SLUGS, publicEvents } from './config';
import { readSheet, planImport, toCsv, yes, markLatest, type ExistingPerson } from './sheet';

export { parseCsv, readSheet, toCsv, householdName } from './sheet';

const key = (slug: string) => slug.replace(/-/g, '_');

/** The guest list sheet's columns. Each event in event.config.ts gets its own Y or N column. */
export const sheetColumns = () => [
  'household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', ...SLUGS.map(key),
  'plus_ones_allowed', 'family_size', 'children', 'email', 'phone', 'group', 'status',
];

export function sheetTemplate(): string {
  const yn = (on: boolean) => (on ? 'Y' : 'N');
  const row = (vals: Record<string, string>) => sheetColumns().map((c) => vals[c] ?? '');
  const everything = Object.fromEntries(SLUGS.map((s) => [key(s), 'Y']));
  const publicOnly = Object.fromEntries(site.events.map((e) => [key(e.slug), yn(!!e.public)]));
  return toCsv([
    sheetColumns(),
    row({ household_id: 'H001', person_id: 'H001-1', household_name: 'The Rivera family', first: 'Sam', last: 'Rivera', adult_or_child: 'adult', ...everything, plus_ones_allowed: '0', email: 'sam@example.com', group: 'Family', status: 'invited' }),
    row({ household_id: 'H001', person_id: 'H001-2', first: 'Lee', last: 'Rivera', adult_or_child: 'child', ...everything, plus_ones_allowed: '0', status: 'invited' }),
    row({ household_id: 'H002', person_id: 'H002-1', first: 'Alex', last: 'Kim', adult_or_child: 'adult', ...publicOnly, plus_ones_allowed: '1', phone: '555-0100', group: 'Friends', status: 'invited' }),
    // A family listed by size: family_size places, and the children column says how many of them are children.
    row({ household_id: 'H003', household_name: 'The Okafor family', last: 'Okafor', adult_or_child: 'adult', ...publicOnly, family_size: '4', children: '2', email: 'okafor@example.com', group: 'Neighbors', status: 'invited' }),
  ]);
}

export interface ImportResult {
  households: number; people: number;
  /** People who were invited before and were taken off because the sheet no longer lists them. */
  removed: number;
  links: { id: string; name: string; email: string; phone: string; url: string }[];
  problems: string[];
}

/** Columns a host might keep in the sheet for their own use. They are read by the demo or simply left alone. */
const IGNORED = ['side', 'nicknames', 'out_of_town', 'notes', 'demo_reply', 'demo_link'];
/** How many statements go in one D1 batch, kept under D1's per-request limits for a long guest list. */
const BATCH_LIMIT = 900;

/**
 * Imports the guest list sheet, one row per person. Rows are matched by their ids, so importing again
 * updates names and invitations without wiping anyone's answers or changing a link that already went out.
 * For each household in the sheet, the sheet is the whole list: anyone no longer on it is marked uninvited.
 * Households missing from the sheet are left alone, so a partial sheet can't wipe out the rest of the list.
 * A household gets a new link when it has none yet, when it comes back after being uninvited, or when
 * `newLinksFor` names it. An uninvited household keeps no link at all.
 * A row with a family_size and no first name stands for a whole family that answers with a headcount.
 */
export async function importGuests(csv: string, origin: string, opts: { newLinksFor?: string[]; isTest?: boolean; codeFor?: (householdId: string) => string } = {}): Promise<ImportResult> {
  const { columns, rows } = readSheet(csv);
  const problems: string[] = [];
  const unknown = rows.length ? columns.filter((k) => !sheetColumns().includes(k) && !IGNORED.includes(k)) : [];
  if (unknown.length) problems.push(`These columns aren’t used and were skipped: ${unknown.join(', ')}. Event columns must match the event slugs in event.config.ts (${SLUGS.map(key).join(', ')}).`);

  const d = db();
  // One read up front, because D1 caps how many queries one request may make.
  const [hRes, pRes] = await d.batch([
    d.prepare('SELECT id, code_hash, status FROM households'),
    d.prepare('SELECT id, household_id, first, last, plus_one_of, status FROM people'),
  ]);
  const known = hRes.results as { id: string; code_hash: string | null; status: string }[];
  const byId = new Map(known.map((k) => [k.id, k]));
  const plan = planImport(rows, pRes.results as ExistingPerson[]);
  problems.push(...plan.problems);

  const links: ImportResult['links'] = [];
  const stmts: D1PreparedStatement[] = [];
  let peopleCount = 0, removed = 0, closed = 0;
  for (const h of plan.households) {
    const existing = byId.get(h.id);
    let codeHash: string | null = null;
    if (h.status === 'invited') {
      // Only a fingerprint of each link is kept, so a household that comes back needs a fresh link to be sent.
      const fresh = !existing?.code_hash || existing.status !== 'invited' || opts.newLinksFor?.includes(h.id);
      codeHash = existing?.code_hash ?? null;
      if (fresh) {
        const code = opts.codeFor?.(h.id) ?? randomToken(16);
        codeHash = await sha256(`link:${code}`);
        links.push({ id: h.id, name: h.name, email: h.email, phone: h.phone, url: `${origin}/invitation/${code}` });
      }
    } else if (existing?.status === 'invited') closed++;
    stmts.push(d.prepare(
      `INSERT INTO households (id, name, code_hash, email, phone, grouping, status, headcount, is_test) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, code_hash = excluded.code_hash, email = excluded.email, phone = excluded.phone,
         grouping = excluded.grouping, status = excluded.status, headcount = excluded.headcount`,
    ).bind(h.id, h.name, codeHash, h.email || null, h.phone || null, h.group || null, h.status, h.headcount, opts.isTest ? 1 : 0));
    h.people.forEach((m, i) => {
      peopleCount++;
      stmts.push(d.prepare(
        `INSERT INTO people (id, household_id, first, last, is_child, plus_ones, status, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET household_id = excluded.household_id, first = excluded.first, last = excluded.last,
           is_child = excluded.is_child, plus_ones = excluded.plus_ones, status = excluded.status, sort = excluded.sort`,
      ).bind(m.id, h.id, m.first, m.last, m.isChild ? 1 : 0, m.plusOnes, m.status, i));
    });
    // Replies stay with the person, so someone added back to the sheet later finds their answers again.
    for (const p of h.dropped) {
      if (p.status === 'invited') removed++;
      if (p.status !== 'uninvited') stmts.push(d.prepare("UPDATE people SET status = 'uninvited' WHERE id = ?").bind(p.id));
    }
    // A named guest someone brings counts only while the person who brought them is still invited.
    stmts.push(d.prepare(
      `UPDATE people SET status = COALESCE((SELECT b.status FROM people b WHERE b.id = people.plus_one_of), 'uninvited')
       WHERE household_id = ? AND plus_one_of IS NOT NULL`,
    ).bind(h.id));
    stmts.push(d.prepare('DELETE FROM invitations WHERE person_id IN (SELECT id FROM people WHERE household_id = ?)').bind(h.id));
    for (const m of h.people) {
      const events = SLUGS.filter((slug) => yes(m.cells[key(slug)]));
      // D1 takes at most 100 values per statement, so a very long event list is split.
      for (let i = 0; i < events.length; i += 40) {
        const part = events.slice(i, i + 40);
        stmts.push(d.prepare(`INSERT INTO invitations (person_id, event) VALUES ${part.map(() => '(?, ?)').join(', ')}`).bind(...part.flatMap((slug) => [m.id, slug])));
      }
    }
  }
  // Each batch runs as one transaction. A list too long for one batch goes in parts, and if a later part
  // fails, the earlier parts stay applied. Importing the same sheet again finishes the job.
  for (let i = 0; i < stmts.length; i += BATCH_LIMIT) await d.batch(stmts.slice(i, i + BATCH_LIMIT));

  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (removed) problems.push(`${plural(removed, 'person who is', 'people who are')} no longer in this sheet ${removed === 1 ? 'was' : 'were'} taken off the guest list.`);
  if (closed) problems.push(`${plural(closed, 'household is', 'households are')} marked uninvited in this sheet, so ${closed === 1 ? 'its link' : 'their links'} no longer work${closed === 1 ? 's' : ''}.`);
  const inSheet = new Set(plan.households.map((h) => h.id));
  if (known.some((k) => k.status === 'invited' && !inSheet.has(k.id))) problems.push('Households not in this sheet were left as they are. Use Remove on the guest list to take one off.');
  return { households: plan.households.length, people: peopleCount, removed, links, problems };
}

export async function newLink(householdId: string, origin: string): Promise<string | null> {
  const code = randomToken(16);
  const res = await db().prepare("UPDATE households SET code_hash = ? WHERE id = ? AND status = 'invited'").bind(await sha256(`link:${code}`), householdId).run();
  return res.meta.changes ? `${origin}/invitation/${code}` : null;
}

export async function deleteHousehold(id: string) {
  const d = db();
  await d.batch([
    d.prepare('DELETE FROM replies WHERE person_id IN (SELECT id FROM people WHERE household_id = ?)').bind(id),
    d.prepare('DELETE FROM invitations WHERE person_id IN (SELECT id FROM people WHERE household_id = ?)').bind(id),
    d.prepare('DELETE FROM people WHERE household_id = ?').bind(id),
    d.prepare('DELETE FROM households WHERE id = ?').bind(id),
  ]);
}

/**
 * Deletes every guest, reply and private address after the event, so nothing personal lingers.
 * The sign-in key is replaced too, which signs everyone out.
 */
export async function deleteEverything() {
  const d = db();
  await d.batch([
    d.prepare('DELETE FROM replies'), d.prepare('DELETE FROM invitations'), d.prepare('DELETE FROM people'),
    d.prepare('DELETE FROM households'), d.prepare('DELETE FROM open_replies'), d.prepare('DELETE FROM attempts'),
    d.prepare("DELETE FROM settings WHERE key LIKE 'address:%' OR key = 'signing_key'"),
  ]);
}

export interface OpenReply {
  id: string; name: string; email: string | null; phone: string | null; attending: number; adults: number; children: number;
  access_note: string | null; note: string | null; created_at: string; latest: number;
}
export interface EventCount { slug: string; invited: number; yesAdults: number; yesKids: number; no: number; waiting: number }

export async function summary() {
  const d = db();
  const [p, i, r, h, o] = await d.batch([
    d.prepare("SELECT p.* FROM people p JOIN households h ON h.id = p.household_id WHERE p.status = 'invited' AND h.status = 'invited'"),
    d.prepare('SELECT person_id, event FROM invitations'),
    d.prepare('SELECT person_id, event, attending FROM replies'),
    d.prepare("SELECT * FROM households WHERE status = 'invited' ORDER BY name"),
    // Every reply is kept. Which one counts is worked out below, so the rule can match names as well as contacts.
    d.prepare('SELECT * FROM open_replies ORDER BY created_at DESC, rowid DESC'),
  ]);
  const people = p.results as Person[];
  const households = h.results as Household[];
  const open = markLatest(o.results as Omit<OpenReply, 'latest'>[]);
  const invited = new Set((i.results as { person_id: string; event: string }[]).map((x) => `${x.person_id}:${x.event}`));
  const isInvited = (person: Person, slug: string) => invited.has(`${person.plus_one_of ?? person.id}:${slug}`);
  const reply = new Map((r.results as { person_id: string; event: string; attending: number }[]).map((x) => [`${x.person_id}:${x.event}`, x.attending]));
  const counts: EventCount[] = SLUGS.map((slug) => {
    const list = people.filter((person) => isInvited(person, slug));
    const ans = (person: Person) => reply.get(`${person.id}:${slug}`);
    return {
      slug,
      invited: list.length,
      yesAdults: list.filter((x) => ans(x) === 1 && !x.is_child).length,
      yesKids: list.filter((x) => ans(x) === 1 && x.is_child).length,
      no: list.filter((x) => ans(x) === 0).length,
      waiting: list.filter((x) => ans(x) === undefined && !x.plus_one_of).length,
    };
  });
  const current = open.filter((x) => x.latest);
  const openYes = current.filter((x) => x.attending);
  const openCount = { replies: current.length, yesAdults: openYes.reduce((n, x) => n + x.adults, 0), yesKids: openYes.reduce((n, x) => n + x.children, 0), no: current.filter((x) => !x.attending).length };
  const publicSlugs = publicEvents.map((e) => e.slug);
  return { people, replies: reply, households, open, counts, openCount, publicSlugs, isInvited };
}

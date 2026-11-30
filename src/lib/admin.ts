import { db, type Household, type Person } from './db';
import { giveBackOpenReplies, randomToken, replaceSigningKey, replySaves, sha256 } from './auth';
import { site, SLUGS, openRsvpEvent } from './config';
import { wallToUtc } from './calendar';
import { readSheet, tidyCells, planImport, householdRenames, householdName, inNameOrder, lettersLost, questionMarkName, questionMarkLetter, garbledName, eventCellRead, fullEmail, rowList, madeName, toCsv, textPhone, unreadablePhone, phoneLostFormat, yes, markLatest, normName, normEmail, phoneDigits, samePhone, placeNumber, type ExistingPerson } from './sheet';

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
  // The examples use ids no host would pick for a real household, so a sheet that still holds them can't hand
  // their links and replies to a real family given the same ids, like H001.
  return toCsv([
    sheetColumns(),
    row({ household_id: 'EX1', person_id: 'EX1-1', household_name: 'The Rivera family', first: 'Sam', last: 'Rivera', adult_or_child: 'adult', ...everything, plus_ones_allowed: '0', email: 'sam@example.com', group: 'Family', status: 'invited' }),
    row({ household_id: 'EX1', person_id: 'EX1-2', first: 'Lee', last: 'Rivera', adult_or_child: 'child', ...everything, plus_ones_allowed: '0', status: 'invited' }),
    row({ household_id: 'EX2', person_id: 'EX2-1', first: 'Alex', last: 'Kim', adult_or_child: 'adult', ...publicOnly, plus_ones_allowed: '1', phone: '555-0100', group: 'Friends', status: 'invited' }),
    // A family listed by size: family_size places, and the children column says how many of them are children.
    row({ household_id: 'EX3', household_name: 'The Okafor family', last: 'Okafor', adult_or_child: 'adult', ...publicOnly, family_size: '4', children: '2', email: 'okafor@example.com', group: 'Neighbors', status: 'invited' }),
  ]);
}

/**
 * The guest list as it is saved now, as a sheet in the template's columns that imports back as it is. It
 * keeps every household_id and person_id, so a host who lost their sheet, or kept two copies, can start
 * again from this one without the ids changing. Removed households and people are kept, marked uninvited.
 */
export async function guestListSheet(): Promise<string> {
  const d = db();
  const [h, p, i] = await d.batch([
    d.prepare('SELECT id, name, email, phone, grouping, status, headcount FROM households ORDER BY name, id'),
    d.prepare('SELECT id, household_id, first, last, is_child, plus_ones, status, sort FROM people WHERE plus_one_of IS NULL ORDER BY household_id, sort, id'),
    d.prepare('SELECT person_id, event FROM invitations'),
  ]);
  const invited = new Set((i.results as { person_id: string; event: string }[]).map((x) => `${x.person_id}:${x.event}`));
  const peopleOf = new Map<string, Person[]>();
  for (const x of p.results as Person[]) peopleOf.set(x.household_id, [...(peopleOf.get(x.household_id) ?? []), x]);
  const rows: string[][] = [sheetColumns()];
  const yn = (id: string) => Object.fromEntries(SLUGS.map((slug) => [key(slug), invited.has(`${id}:${slug}`) ? 'Y' : 'N']));
  for (const hh of h.results as Household[]) {
    const people = peopleOf.get(hh.id) ?? [];
    if (!people.length) continue;
    // A name the site made from the people is left blank, so it keeps following them when someone is renamed.
    // It is made from the people invited: those marked invited now, or, for a household taken off with Remove,
    // the ones who were invited when it was removed, which the import compares it with too. Only when nobody
    // in it was invited is it made from all of them. Any other name was typed by the host, and is written out to keep.
    const listedNow = people.filter((x) => hh.status === 'invited' && x.status === 'invited');
    const listedThen = people.filter((x) => x.status === 'invited');
    const made = madeName(hh.name, hh.headcount ? [{ first: '', last: people.find((x) => x.status === 'invited')?.last ?? people[0].last }] : listedNow.length ? listedNow : listedThen.length ? listedThen : people, !!hh.headcount, hh.id);
    const name = made ? '' : hh.name;
    const contact = { household_name: name, email: hh.email ?? '', phone: textPhone(hh.phone), group: hh.grouping ?? '' };
    // The contact goes on the first row still invited, so deleting the uninvited rows to tidy the sheet keeps it.
    const contactRow = Math.max(0, people.findIndex((x) => listedNow.includes(x)));
    const row = (vals: Record<string, string>) => sheetColumns().map((c) => vals[c] ?? '');
    if (hh.headcount) {
      // A family listed by size is one row. Its places share their invitations, so the first place gives them.
      const places = people.filter((x) => x.status === 'invited');
      const first = places[0] ?? people[0];
      // Counted from the family's numbered places whatever their status, because a household taken off with
      // Remove, or marked uninvited, keeps its places that way, and bringing it back needs its children.
      const kids = people.filter((x) => placeNumber(x) && placeNumber(x) <= hh.headcount! && x.is_child).length;
      rows.push(row({
        household_id: hh.id, ...contact, last: first.last, adult_or_child: 'adult', ...yn(first.id),
        family_size: String(hh.headcount), children: kids ? String(kids) : '', status: hh.status === 'invited' ? 'invited' : 'uninvited',
      }));
      continue;
    }
    people.forEach((x, n) => rows.push(row({
      household_id: hh.id, person_id: x.id, first: x.first, last: x.last, adult_or_child: x.is_child ? 'child' : 'adult', ...yn(x.id),
      plus_ones_allowed: String(x.plus_ones), status: hh.status === 'invited' && x.status === 'invited' ? 'invited' : 'uninvited',
      ...(n === contactRow ? contact : { household_name: name }),
    })));
  }
  return toCsv(rows);
}

export interface ImportResult {
  /** True when nothing was written: a preview, or an import stopped by a blocker or refused. */
  previewOnly: boolean;
  households: number; people: number;
  /** People who were invited before and are taken off because the sheet no longer lists them. */
  removed: number;
  /** Their names, with their household, so a swap of one person for another isn't hidden by totals that match. */
  removedNames: string[];
  /** Households new to the guest list, and households that get a new personal link. */
  added: number; newLinks: number;
  addedNames: string[];
  /** Households new to the guest list that the sheet marks uninvited, so they're saved but get no link and don't count. */
  addedUninvited: string[];
  /**
   * People added to a household that was already on the guest list, with that household. Someone listed there
   * before and added back keeps their answers, and `earlier` says what they were, event by event, because they
   * count again without anyone being asked.
   */
  addedPeople: { id: string; name: string; household: string; earlier: string[] }[];
  moves: { id: string; name: string; from: string; to: string }[];
  /** For each event, how many invited people the sheet's households have now and will have after the import. */
  invited: { slug: string; title: string; now: number; after: number }[];
  renames: { id: string; from: string; to: string }[];
  /** Households whose household_id changed while their people kept their ids. They keep their link, reply and note. */
  householdRenames: { from: string; to: string; name: string }[];
  /** Households now listed by size, whose named people become numbered places and keep their answers. */
  toCounted: { id: string; names: string[] }[];
  /** Households whose id comes back with none of the same people, so they start over with a new link. */
  restarted: { id: string; name: string }[];
  /**
   * Households whose person_ids all come back with names none of their people had, so they start over as
   * another family, also listed in `restarted`, unless `kept` says the host chose to keep them as the same family.
   */
  newFamily: { id: string; name: string; was: string; kept: boolean }[];
  /** Households missing from the sheet that have nobody left on the guest list, so they are marked uninvited. */
  emptied: { id: string; name: string }[];
  /**
   * Households that keep their link though someone in them moved out or was taken off. Everyone who had the
   * link still has it. `noteCleared` is set when the person who last answered left, so their note and
   * accommodations no longer show to the people still there.
   */
  lostPeople: { id: string; name: string; who: string[]; noteCleared: boolean }[];
  /**
   * The note and accommodations an import clears because the person who wrote them left, with their text, so
   * the host can copy them before Apply. The household is asked to finish its reply again.
   */
  clearedNotes: { id: string; name: string; by: string; note: string | null; access: string | null }[];
  /** Families listed by size that now have fewer places. */
  shrunk: { id: string; name: string; from: number; to: number }[];
  /** Families listed by size that now have more places. */
  grown: { id: string; name: string; from: number; to: number }[];
  /**
   * Families listed by size that had replied and whose places change, in number or in how many are children.
   * Their reply is kept as the same numbers where those still fit (`kept`). An event whose numbers no longer
   * fit is cleared (`cleared`), and `asked` says the family is asked to reply again for what's missing.
   */
  /** `late` marks a family that replied again while the Apply saved, so its new reply stays and it is asked to look it over. */
  recounted: { id: string; name: string; kept: string[]; cleared: string[]; asked: boolean; late?: boolean }[];
  /** Households marked uninvited in this sheet, so their link stops working, and whether they had replied. */
  closed: { id: string; name: string; replied: boolean }[];
  /** Households whose name, email, phone or group changes, with what changes. */
  detailChanges: { id: string; name: string; changes: string[] }[];
  /**
   * People who stay in their household but gain or lose an event, with the answer they gave it, if any, so a
   * column sorted on its own or pasted a row off shows up though the totals match. A family listed by size is
   * named once, by the household's name.
   */
  eventChanges: { id: string; name: string; household: string; slug: string; title: string; change: 'gains' | 'loses'; answered: 'yes' | 'no' | null }[];
  /**
   * People listed by name who switch between adult and child, with the events they said yes to, because their
   * yes moves between the adult and child counts the caterer gets. A family listed by size is in `recounted`.
   */
  ageChanges: { id: string; name: string; household: string; to: 'adult' | 'child'; yesTo: string[] }[];
  /** People who may now bring more or fewer guests. Guests taken off by a lower number are in `guestsRemoved` too. */
  plusChanges: { id: string; name: string; household: string; from: number; to: number }[];
  /** Households that come back after being removed or uninvited, with their earlier reply and note. */
  comingBack: { id: string; name: string }[];
  /** Columns the sheet leaves out, whose saved values stay as they are. */
  keptColumns: string[];
  /** Guests taken off because the person who brought them may now bring fewer. `name` is empty for a guest whose name wasn't given. */
  guestsRemoved: { name: string; of: string; allowed: number }[];
  links: { id: string; name: string; email: string; phone: string; url: string }[];
  /** New links not saved, because another import or a New link changed that household at the same moment. */
  linksSkipped: number;
  /** A fingerprint of the changes the preview showed, so Apply can refuse when the guest list changed since. */
  plan: string;
  /**
   * Which Delete everything the guest list was read after, so an Apply can tell that one ran since its preview.
   * Empty when it was never used.
   */
  deletedMark: string;
  /**
   * Why Apply wrote nothing: the guest list changed since the preview, Delete everything was used since, or
   * this preview was applied already.
   */
  refused?: 'changed' | 'deleted' | 'applied';
  /**
   * With `markUnshown`, the marks to hand to linksShown once the page with the new links is ready. A part of
   * the links whose save never answered keeps its mark, so its households are offered by the recovery.
   */
  unshown?: string[];
  /** New links whose save never answered, so they may be saved without anyone seeing them. */
  linksUnsure?: boolean;
  problems: string[];
  /** Set when an Apply stopped partway. Its first problem says why and what was saved. */
  stopped?: boolean;
  /** Set when an Apply stopped before any part of it was saved. */
  nothingSaved?: boolean;
  /** Anything here stopped the import before it changed anything. */
  blockers: string[];
}

/** The event slugs that invitations or replies are saved under. */
const STORED_EVENTS = 'SELECT DISTINCT event FROM invitations UNION SELECT DISTINCT event FROM replies';

/**
 * A sentence for invitations or replies saved under an event slug that event.config.ts no longer has, as
 * after a slug was renamed. They stop counting without a word otherwise. Empty when there are none.
 */
function lostEvents(stored: { event: string }[]): string {
  const gone = stored.map((x) => x.event).filter((e) => !SLUGS.includes(e));
  if (!gone.length) return '';
  return `Invitations or replies are saved for ${gone.join(', ')}, which ${gone.length === 1 ? 'isn’t an event' : 'aren’t events'} in event.config.ts any more, so they don’t count anywhere. If you renamed an event’s slug, change it back to keep them. The events now are ${SLUGS.join(', ')}.`;
}
export async function orphanedEvents(): Promise<string> {
  return lostEvents((await db().prepare(STORED_EVENTS).all<{ event: string }>()).results);
}

/** The template's example rows by household_id, first and last name, to catch a sheet that still has them. */
const EXAMPLES = new Set(readSheet(sheetTemplate()).rows.map((r) => `${r.cells.household_id}\u0000${normName(r.cells.first)}\u0000${normName(r.cells.last)}`));
const templateRows = (rows: { row: number; cells: Record<string, string> }[]) =>
  rows.filter((r) => EXAMPLES.has(`${r.cells.household_id ?? ''}\u0000${normName(r.cells.first)}\u0000${normName(r.cells.last)}`)).map((r) => r.row);

/** Columns a host might keep in the sheet for their own use. They are read by the demo or simply left alone. */
const IGNORED = ['side', 'nicknames', 'out_of_town', 'notes', 'demo_reply', 'demo_link'];
/** Where an Apply keeps the households that lost someone until all of it is saved. */
const PENDING_LOST = 'import_lost_people';
/** Where each Apply's token is kept, as `import_applied:<token>`, so the same Apply can never run twice. */
const APPLIED = 'import_applied:';
/** Changed by every Delete everything, so an import that was saving at that moment stops. */
const DELETED = 'guests_deleted';
/** Changed by every Erase, so an import that was saving at that moment can't write the household back. */
const ERASED = 'household_erased';
/**
 * Changed by every change to the guest list: each part of an Apply, Remove, New link, New links, Erase and
 * Delete everything. An Apply saves only while it holds the mark it read or the one it set itself, so a change
 * made from another tab or by a co-host while it was saving stops it, instead of being undone or half merged.
 */
const LIST_VERSION = 'guest_list_version';
const newVersion = (d: D1Database, mark = randomToken(9)) =>
  d.prepare(`INSERT INTO settings (key, value) VALUES ('${LIST_VERSION}', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(mark);
/** How many statements go in one D1 batch, kept under D1's per-request limits for a long guest list. */
const BATCH_LIMIT = 900;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const fullName = (p: { first: string; last: string }) => [p.first, p.last].filter(Boolean).join(' ');
/** The words of a person's name, leaving out the Guest and number a family listed by size gives each place. */
const nameWords = (p: { first: string; last: string }) =>
  new Set(normName(`${p.first} ${p.last}`).split(/[\s\-'’.,]+/).filter((w) => w && w !== 'guest' && !/^\d+$/.test(w)));

/** How many single-letter changes turn one word into the other, to spot a misspelled event column. */
function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** A column named almost like an event, such as `partyy`, `shabat` or `party_rsvp`. A host's own `thank_you_sent` isn't. */
const nearEvent = (column: string, eventKey: string) =>
  column.includes(eventKey) || (column.length >= 3 && eventKey.includes(column)) || distance(column, eventKey) <= (eventKey.length >= 6 ? 2 : 1);

/** Writes a new link only while the household still has the link this run read, so two runs can't undo each other. */
const linkWrite = (d: D1Database, hash: string, id: string, expected: string | null, batch: string) =>
  d.prepare("UPDATE households SET code_hash = ?, opened_at = NULL, link_batch = ? WHERE id = ? AND status = 'invited' AND code_hash IS ?").bind(hash, batch, id, expected);
/**
 * Saved with an Apply that makes new links, under the Apply's mark, and taken off by linksShown once the page
 * that shows them is ready. One that stays means the Apply stopped, as on Cloudflare's Error 1102 page, after
 * saving links nobody saw. Only those households' links are replaced to recover, never links already sent.
 */
const UNSHOWN = 'unshown:';
/** Takes off the mark importGuests left for its new links, once the page holding them is about to be shown. */
export async function linksShown(marks: string[] | undefined): Promise<void> {
  if (marks?.length) await db().prepare(`DELETE FROM settings WHERE key IN (${marks.map(() => '?').join(', ')})`).bind(...marks).run();
}
const markUnshown = (d: D1Database, mark: string) =>
  d.prepare("INSERT INTO settings (key, value) VALUES (?, datetime('now')) ON CONFLICT(key) DO NOTHING").bind(mark);
/** New links saved in one batch, with room for a guard and a mark beside each link and its reset. */
const LINKS_PER_BATCH = (BATCH_LIMIT - 10) / 2;
/** An error from the database can quote what was being saved, so emails, long codes and quoted values are blanked. */
export const scrubbed = (err: unknown) => (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 300)
  .replace(/[^\s@]+@[^\s@]+/g, '[email]').replace(/[A-Za-z0-9_-]{16,}/g, '[code]').replace(/'[^']*'|"[^"]*"/g, '[value]');

/**
 * Imports the guest list sheet, one row per person. Rows are matched by their ids, so importing again
 * updates names and invitations without wiping anyone's answers or changing a link that already went out.
 * For each household in the sheet, the sheet is the whole list: anyone no longer on it is marked uninvited.
 * Households missing from the sheet are left alone, so a partial sheet can't wipe out the rest of the list.
 * A household gets a new link when it has none yet, when it comes back after being uninvited, or when
 * `newLinksFor` names it. An uninvited household keeps no link at all.
 * A row with a family_size and no first name stands for a whole family that answers with a headcount.
 * With `preview`, it works out every change and writes nothing, so the host can check before applying.
 * With `expectPlan`, it writes only if the changes are still the ones that preview showed, and with
 * `token` it refuses a preview that was already applied, such as a page sent again by a refresh. With
 * `expectDeleted`, the preview's deletedMark, it refuses a preview made before Delete everything was used.
 */
export async function importGuests(csv: string, origin: string, opts: { newLinksFor?: string[]; keepFor?: string[]; isTest?: boolean; codeFor?: (householdId: string) => string; preview?: boolean; expectPlan?: string; expectDeleted?: string; token?: string; markUnshown?: boolean } = {}): Promise<ImportResult> {
  // A sheet sent back from the preview's text box comes with CRLF line breaks, where the file had LF. A line
  // break inside a quoted cell would then read differently at Apply and look like a change nobody made.
  const { columns, rows, repeated, headerBelow } = readSheet(csv.replace(/\r\n?/g, '\n'));
  const problems: string[] = tidyCells(rows);
  const blockers: string[] = [];
  // An empty template, a header row alone or the wrong file would otherwise preview as 0 households and apply
  // as if it worked, though nothing was read.
  if (!rows.length && !headerBelow) blockers.push(`This sheet has no guest rows${columns.length ? ', only a header row' : ''}, so there’s nothing to import. Check that you chose the right file and that it was saved with your guests in it.`);
  if (headerBelow) blockers.push(`Row ${headerBelow.titleRow} isn’t the header row, so the site can’t tell which column is which. The header row, with household_id, is row ${headerBelow.headerRow}. Delete the ${headerBelow.headerRow - headerBelow.titleRow === 1 ? 'row' : 'rows'} above it, then import again.`);
  // Only the first of two columns with the same name is read. For a column the import uses, the other may be
  // the one the host filled in, such as an old party column of N beside a newer Party column of Y.
  const usedTwice = repeated.filter((k) => sheetColumns().includes(k));
  if (usedTwice.length) blockers.push(`The sheet has more than one ${usedTwice.join(', ')} column, and only the first of each would be read. Delete or rename the one you don’t use, then import again.`);
  if (repeated.length > usedTwice.length) problems.push(`The sheet has more than one column named ${repeated.filter((k) => !usedTwice.includes(k)).join(', ')}. The site doesn’t use ${repeated.length - usedTwice.length === 1 ? 'it' : 'them'}, so nothing changes.`);
  const unknown = rows.length ? columns.filter((k) => !sheetColumns().includes(k) && !IGNORED.includes(k)) : [];
  const eventKeys = SLUGS.map(key);
  // A Y or N column named almost like an event is almost always that event with a typo. Skipping it would
  // quietly take everyone off that event, so it stops the import instead. Other Y or N columns are the host's own.
  const looksLikeEvent = unknown.filter((k) => eventKeys.some((e) => nearEvent(k, e)) && rows.some((r) => /^(y|n|yes|no)$/i.test(r.cells[k] ?? '')));
  const otherUnknown = unknown.filter((k) => !looksLikeEvent.includes(k));
  if (looksLikeEvent.length) blockers.push(`The column${looksLikeEvent.length === 1 ? '' : 's'} ${looksLikeEvent.join(', ')} hold${looksLikeEvent.length === 1 ? 's' : ''} Y or N and ${looksLikeEvent.length === 1 ? 'is' : 'are'} named almost like an event, but ${looksLikeEvent.length === 1 ? 'isn’t one' : 'aren’t events'}. Event columns must be named ${eventKeys.join(', ')}. If it’s a column of your own, give it a name that’s further from the event’s.`);
  const missingEvents = rows.length ? eventKeys.filter((k) => !columns.includes(k)) : [];
  // A column cleared by mistake takes everyone off its event, just as a missing one would.
  const blankEvents = rows.length ? eventKeys.filter((k) => columns.includes(k) && rows.every((r) => !(r.cells[k] ?? '').trim())) : [];
  if (blankEvents.length) blockers.push(`The ${blankEvents.join(', ')} column${blankEvents.length === 1 ? ' is' : 's are'} empty for everyone, so nobody would be invited to ${blankEvents.length === 1 ? 'that event' : 'those events'}. Put Y or N for each person. If nobody is invited yet, put N.`);
  // A column of ticks or of “Yes!” reads as not invited in every row, which would take everyone off its event.
  const unreadEvents = rows.length ? eventKeys.filter((k) => !blankEvents.includes(k) && columns.includes(k) && rows.every((r) => !(r.cells[k] ?? '').trim() || !eventCellRead(r.cells[k]))) : [];
  if (unreadEvents.length) {
    const example = rows.map((r) => (r.cells[unreadEvents[0]] ?? '').trim()).find(Boolean);
    blockers.push(`The ${unreadEvents.join(', ')} column${unreadEvents.length === 1 ? ' has' : 's have'} nothing the site reads as Y or N, like “${example}”, so nobody would be invited to ${unreadEvents.length === 1 ? 'that event' : 'those events'}. Put Y or N for each person.`);
  }
  if (missingEvents.length) blockers.push(`The sheet has no ${missingEvents.join(', ')} column, so nobody would be invited to ${missingEvents.length === 1 ? 'that event' : 'those events'}. Add the column with Y or N for each person.`);
  if (otherUnknown.length) problems.push(`These columns aren’t used and were skipped: ${otherUnknown.join(', ')}.`);

  const d = db();
  // One read up front, because D1 caps how many queries one request may make.
  const [hRes, pRes, iRes, tRes, rRes, lRes, eRes, wRes, xRes, vRes] = await d.batch([
    // Every column, so a household whose id changes is copied whole, columns added to a customized copy included.
    d.prepare('SELECT * FROM households'),
    d.prepare('SELECT id, household_id, first, last, plus_one_of, status, is_child, plus_ones FROM people ORDER BY household_id, sort, id'),
    d.prepare('SELECT person_id, event FROM invitations'),
    // Every Apply's token is kept, even through Delete everything, so a page sent again from any earlier Apply
    // is refused. A database made by an earlier copy of the kit may hold one more in the plain import_applied row.
    d.prepare("SELECT 1 AS x FROM settings WHERE (key = 'import_applied' AND value = ?) OR key = ?").bind(opts.token ?? '', `${APPLIED}${opts.token ?? ''}`),
    d.prepare('SELECT r.person_id, r.event, r.attending FROM replies r JOIN people p ON p.id = r.person_id WHERE p.plus_one_of IS NULL'),
    d.prepare(`SELECT value FROM settings WHERE key = '${PENDING_LOST}'`),
    d.prepare(STORED_EVENTS),
    d.prepare(`SELECT value FROM settings WHERE key = '${DELETED}'`),
    d.prepare(`SELECT value FROM settings WHERE key = '${ERASED}'`),
    d.prepare(`SELECT value FROM settings WHERE key = '${LIST_VERSION}'`),
  ]);
  const versionMark = (vRes.results[0] as { value?: string } | undefined)?.value ?? null;
  const deletedMark = (wRes.results[0] as { value?: string } | undefined)?.value ?? null;
  const erasedMark = (xRes.results[0] as { value?: string } | undefined)?.value ?? null;
  const gone = lostEvents(eRes.results as { event: string }[]);
  if (gone) problems.push(gone);
  const examples = templateRows(rows);
  if (examples.length) problems.push(`${examples.length === 1 ? 'Row' : 'Rows'} ${examples.join(', ')} ${examples.length === 1 ? 'looks' : 'look'} like the template’s example rows (the Rivera family, Alex Kim and the Okafor family). Delete ${examples.length === 1 ? 'it' : 'them'} from the sheet unless they’re really your guests, or they’ll be counted.`);
  type Known = {
    id: string; name: string; code_hash: string | null; status: string; email: string | null; phone: string | null; grouping: string | null;
    headcount: number | null; changed_by: string | null; changed_by_id: string | null; note: string | null; access_note: string | null; rev: string | null;
    coming: number | null;
  };
  type Stored = ExistingPerson & { is_child: number; plus_ones: number };
  // A household id change keeps the link marked as moving until the old row is gone, and no link opens a
  // marked one. One left that way is put right first, when no other household holds that link.
  const repairs: D1PreparedStatement[] = [];
  const held = new Set((hRes.results as Known[]).map((k) => k.code_hash).filter(Boolean));
  for (const k of hRes.results as Known[]) {
    if (!k.code_hash?.startsWith('moving:')) continue;
    const bare = k.code_hash.slice(7);
    if (held.has(bare)) {
      problems.push(`Household ${k.id} (${k.name}) has a personal link that didn’t finish moving to it from its old household id, so the link doesn’t open it. Use New link beside ${k.name} on the guest list below and send the household its new link.`);
      continue;
    }
    k.code_hash = bare;
    held.add(bare);
    repairs.push(d.prepare("UPDATE households SET code_hash = substr(code_hash, 8) WHERE id = ? AND code_hash LIKE 'moving:%'").bind(k.id));
  }
  const savedIds = new Set((hRes.results as Known[]).map((k) => k.id));
  // A household whose id changed while its people kept theirs is planned as if it already had the new id,
  // so it keeps its link, reply and note. Its row moves to the new id first thing in the Apply.
  const renamed = householdRenames(rows, pRes.results as Stored[], new Map((hRes.results as Known[]).map((k) => [k.id, k.name]))).filter((r) => !savedIds.has(r.to));
  const newId = new Map(renamed.map((r) => [r.from, r.to]));
  const known = (hRes.results as Known[]).map((k) => (newId.has(k.id) ? { ...k, id: newId.get(k.id)! } : k));
  const byId = new Map(known.map((k) => [k.id, k]));
  const existingPeople = (pRes.results as Stored[]).map((p) => (newId.has(p.household_id) ? { ...p, household_id: newId.get(p.household_id)! } : p));
  const personById = new Map(existingPeople.map((p) => [p.id, p]));
  const invitedNow = new Map<string, Set<string>>();
  for (const x of iRes.results as { person_id: string; event: string }[]) {
    const set = invitedNow.get(x.person_id);
    if (set) set.add(x.event);
    else invitedNow.set(x.person_id, new Set([x.event]));
  }
  const answer = new Map((rRes.results as { person_id: string; event: string; attending: number }[]).map((x) => [`${x.person_id}:${x.event}`, x.attending]));
  const eventsOf = (m: { cells: Record<string, string> }) => SLUGS.filter((slug) => yes(m.cells[key(slug)]));
  const plan = planImport(rows, existingPeople, SLUGS.map(key));
  problems.push(...plan.problems);
  blockers.push(...plan.blockers);
  // An invited household with N for every event still gets a personal link, and a mail merge of the links
  // would send it one that opens the site, though it is invited to nothing there.
  const toNothing = SLUGS.length ? plan.households.filter((h) => h.status === 'invited' && !h.people.some((m) => m.status === 'invited' && eventsOf(m).length)) : [];
  if (toNothing.length) {
    const one = toNothing.length === 1;
    const names = toNothing.length > 8 ? `${toNothing.slice(0, 6).map((h) => `${h.name} (${h.id})`).join(', ')} and ${toNothing.length - 6} more` : toNothing.map((h) => `${h.name} (${h.id})`).join(', ');
    problems.push(`${one ? 'This household is' : `${toNothing.length} households are`} invited to no event, with no Y in any event column, but ${one ? 'it still gets a personal link' : 'each still gets a personal link'} that signs in to the site: ${names}. If ${one ? 'it isn’t' : 'they aren’t'} invited yet, put uninvited in the status column, so ${one ? 'it gets' : 'they get'} no link until you invite ${one ? 'it' : 'them'}.`);
  }
  // Grouped once, because a long guest list would otherwise be searched again for every household and person.
  const listedIn = new Map<string, ExistingPerson[]>();
  const guestsOf = new Map<string, ExistingPerson[]>();
  const add = <T>(map: Map<string, T[]>, k: string, p: T) => {
    const list = map.get(k);
    if (list) list.push(p);
    else map.set(k, [p]);
  };
  for (const p of existingPeople) {
    if (p.plus_one_of) add(guestsOf, p.plus_one_of, p);
    else add(listedIn, p.household_id, p);
  }
  // A sheet without the household_name column keeps a name an earlier sheet gave, like "The Rivera family".
  // A name the site made from the people follows them, the same test the home page uses for its greeting.
  if (rows.length && !columns.includes('household_name')) {
    for (const h of plan.households) {
      const k = byId.get(h.id);
      const listed = (listedIn.get(h.id) ?? []).filter((p) => p.status === 'invited');
      if (k && listed.length && !madeName(k.name, listed, !!k.headcount, k.id)) h.name = k.name;
    }
  }
  // A household that stays off the list after a Remove keeps the name the site made from the people invited
  // then. Its rows all say uninvited, so the name made from them would also greet someone taken off on their own.
  for (const h of plan.households) {
    const k = byId.get(h.id);
    if (!k || k.status === 'invited' || h.status === 'invited' || k.headcount || h.headcount || h.people.some((m) => (m.cells.household_name ?? '').trim())) continue;
    const then = (listedIn.get(h.id) ?? []).filter((p) => p.status === 'invited');
    if (then.length && madeName(k.name, then, false, k.id)) h.name = k.name;
  }

  // A sheet opened in Excel and saved again can come back with 4.47946E+11 for a phone number, or with its
  // spacing, plus sign or leading 0 gone. Those digits can't be read back, so the saved number is kept, and the
  // host is told which households to check.
  const lostPhones: string[] = [];
  for (const h of plan.households) {
    if (h.phone === null) continue;
    const saved = byId.get(h.id)?.phone ?? null;
    if (unreadablePhone(h.phone)) {
      lostPhones.push(`${h.name} (household ${h.id}${saved ? '' : ', no phone saved'})`);
      h.phone = saved ? null : '';
    } else if (phoneLostFormat(saved, h.phone)) h.phone = null;
  }
  if (lostPhones.length) {
    problems.push(`${lostPhones.length === 1 ? 'A phone number reads' : `${lostPhones.length} phone numbers read`} like 4.47946E+11, the way Excel saves a long number it changed, so ${lostPhones.length === 1 ? 'its digits are' : 'their digits are'} lost: ${lostPhones.join(', ')}. The phone numbers saved for them stay as they are. To change one, format the phone column as text in your spreadsheet, type the number again, and import again.`);
  }

  const movedAway = new Set(plan.moves.map((m) => m.id));
  // Everyone who was invited in a household and leaves it in this import, by a move or by being taken off.
  const leaving = new Map<string, ExistingPerson[]>();
  for (const m of plan.moves) {
    const p = personById.get(m.id);
    if (p?.status === 'invited') add(leaving, m.from, p);
  }

  const result: ImportResult = {
    previewOnly: true, households: plan.households.length, people: 0, removed: 0, removedNames: [], added: 0, addedNames: [], addedUninvited: [], addedPeople: [], newLinks: 0,
    moves: plan.moves, renames: plan.renames,
    householdRenames: renamed.map((r) => ({ ...r, name: plan.households.find((h) => h.id === r.to)?.name ?? byId.get(r.to)?.name ?? r.to })), toCounted: plan.toCounted, restarted: [], newFamily: [], emptied: [], lostPeople: [], clearedNotes: [], shrunk: [], grown: [], recounted: [], closed: [], detailChanges: [], eventChanges: [], ageChanges: [], plusChanges: [], comingBack: [], guestsRemoved: [],
    keptColumns: [], links: [], linksSkipped: 0, plan: '', problems, blockers, invited: [],
    deletedMark: deletedMark ? (await sha256(`deleted:${deletedMark}`)).slice(0, 16) : '',
  };
  const sheetIds = new Set(plan.households.map((h) => h.id));
  const nowRows = (iRes.results as { person_id: string; event: string }[]).filter((x) => {
    const p = personById.get(x.person_id);
    // Someone whose household was taken off with Remove doesn't count now, as on the Replies page.
    return p && p.status === 'invited' && !p.plus_one_of && sheetIds.has(p.household_id) && byId.get(p.household_id)?.status === 'invited';
  });
  result.invited = site.events.map((e) => ({
    slug: e.slug, title: e.title,
    now: nowRows.filter((x) => x.event === e.slug).length,
    after: plan.households.reduce((n, h) => n + h.people.filter((m) => m.status === 'invited' && h.status === 'invited' && yes(m.cells[key(e.slug)])).length, 0),
  }));
  if (plan.households.some((h) => byId.has(h.id))) result.keptColumns = plan.absent;
  const stmts: D1PreparedStatement[] = [];
  const renameStmts: D1PreparedStatement[] = [];
  /**
   * Statements saved in the same batch as the one before them. A long guest list is saved in several batches,
   * and a household id change or a recount stopped between two of them would leave a link no one can open,
   * or a family's answers cleared and never written again.
   */
  const joined = new WeakSet<D1PreparedStatement>();
  const glued = (list: D1PreparedStatement[]) => {
    list.slice(1).forEach((x) => joined.add(x));
    return list;
  };
  // Read from the saved row itself, so a column added to the table later is copied too.
  const cols = Object.keys((hRes.results[0] ?? {}) as Record<string, unknown>).filter((c) => c !== 'id' && c !== 'code_hash').map((c) => `"${c.replace(/"/g, '""')}"`).join(', ');
  for (const r of renamed) {
    // The new row holds a marked copy of the link's fingerprint until the old row is gone, because two
    // households can't hold the same one. Replies and invitations belong to people, so they follow them.

    renameStmts.push(...glued([
      d.prepare(`INSERT INTO households (id, code_hash, ${cols}) SELECT ?, 'moving:' || code_hash, ${cols} FROM households WHERE id = ?`).bind(r.to, r.from),
      d.prepare('UPDATE people SET household_id = ? WHERE household_id = ?').bind(r.to, r.from),
      d.prepare('DELETE FROM households WHERE id = ?').bind(r.from),
      d.prepare("UPDATE households SET code_hash = substr(code_hash, 8) WHERE id = ? AND code_hash LIKE 'moving:%'").bind(r.to),
    ]));
  }
  // New links are written last, after everything else, so a failure partway never leaves a household with a
  // link nobody was shown. Each part is returned as soon as it's saved.
  const linkParts: { make: (tag: string) => Promise<{ stmt: D1PreparedStatement; reset: D1PreparedStatement; link: ImportResult['links'][number] }> }[] = [];
  /** Households that get a link without newLinksFor, which is part of what the preview promised. */
  const freshIds: string[] = [];
  const clearNotes: Known[] = [];
  /** For each household in clearNotes, its people who aren't staying, so a note one of them saves meanwhile goes too. */
  const notStaying = new Map<string, string[]>();
  const clearFor = (k: Known, stays: Set<string>) => {
    clearNotes.push(k);
    notStaying.set(k.id, (listedIn.get(k.id) ?? []).map((p) => p.id).filter((id) => !stays.has(id)));
  };
  /** Households whose people, invitations, note or answers the import changes. Each gets a new rev once it's saved. */
  const newRev = new Set<string>();
  /**
   * Each recount's first statement, and the one that asks the family again when it replied meanwhile, by
   * household, so the result names only the recounts that really happened.
   */
  const recountCleanups = new Map<D1PreparedStatement, string>();
  const recountAsks = new Map<D1PreparedStatement, { id: string; name: string }>();
  /** Numbered places dropped from a family listed by size that stays one. They hold no link or note of their own. */
  const placesDropped = new Set<string>();
  let closed = 0;
  /**
   * The note and accommodations are written by whoever answered. Once that person is no longer one of the
   * household's invited people, the people still there shouldn't see them. A reply saved before the site kept
   * the answerer's id names them by first name only, so for those any stayer with that first name counts.
   */
  const answererLeft = (k: Known, stays: Set<string>) => {
    if (k.changed_by_id) return !stays.has(k.changed_by_id);
    if (!k.changed_by) return false;
    const them = (listedIn.get(k.id) ?? []).filter((p) => normName(p.first) === normName(k.changed_by));
    return !them.some((p) => stays.has(p.id));
  };
  /** One event's saved answers from a family listed by size, as the family gave them: "2 adults and 1 child coming". */
  const numbersSaid = (places: { child: boolean; a: number | undefined }[]) => {
    const yesTo = places.filter((x) => x.a === 1);
    const split = places.some((x) => x.child) && places.some((x) => !x.child);
    const grown = yesTo.filter((x) => !x.child).length;
    const kids = yesTo.length - grown;
    return !yesTo.length ? 'no one coming'
      : !split ? `${yesTo.length} coming`
      : `${[grown ? plural(grown, 'adult', 'adults') : '', kids ? plural(kids, 'child', 'children') : ''].filter(Boolean).join(' and ')} coming`;
  };
  const asNumbers = (title: string, places: { child: boolean; a: number | undefined }[]) => `${title}, ${numbersSaid(places)}`;
  /**
   * A family listed by size answers with numbers, and its places are filled in order, adults first, so a
   * change to its size or to how many are children can turn a place that answered as an adult into a child.
   * The same holds when named people become a family listed by size, or the other way round, because the
   * person_ids stay while who is a child changes. The saved answers are written again as the same numbers on
   * the new places. An event whose numbers no longer fit is cleared, and a new place is left unanswered, so
   * the family is asked about it rather than counted for it. Answers left on a place that comes back belonged
   * to an earlier size, so they go too. Named people get a number's answers only when it says the same for
   * each of them, like 2 of 2 children coming, because "1 of 2" can't say which one.
   */
  const recount = (h: (typeof plan.households)[number], k: Known) => {
    const listed = (listedIn.get(h.id) ?? []) as Stored[];
    // A household taken off whole may have had its people marked uninvited with it. A family listed by size
    // always numbers its places from 1, so its size says which of them were its places then.
    const places = k.headcount ? listed.filter((p) => placeNumber(p) && placeNumber(p) <= k.headcount!) : null;
    const oldPlaces = k.status === 'invited' || (!places && listed.some((p) => p.status === 'invited'))
      ? listed.filter((p) => p.status === 'invited')
      : places ?? listed;
    const oldById = new Map(oldPlaces.map((p) => [p.id, p]));
    const named = !h.headcount;
    const newPlaces = h.people.filter((m) => m.status === 'invited').map((m) => ({
      id: m.id, child: m.isChild ?? !!(personById.get(m.id) as Stored | undefined)?.is_child, events: new Set(eventsOf(m)),
    }));
    // Named people who were numbered places hold answers that only ever meant a number, so those are checked always.
    const unchanged = !(named && k.headcount) && oldPlaces.length === newPlaces.length && newPlaces.every((n) => {
      const o = oldById.get(n.id);
      return !!o && !!o.is_child === n.child;
    });
    if (unchanged) return null;
    const writes: [string, string, number][] = [];
    const kept: string[] = [];
    const cleared: string[] = [];
    let asked = false;
    const split = (list: { child: boolean }[]) => list.some((x) => x.child) && list.some((x) => !x.child);
    for (const e of site.events) {
      const was = oldPlaces.filter((p) => invitedNow.get(p.id)?.has(e.slug)).map((p) => ({ child: !!p.is_child, a: answer.get(`${p.id}:${e.slug}`) }));
      const now = newPlaces.filter((n) => n.events.has(e.slug));
      // An event with no answer has nothing to carry, and one the family loses is reported with the event changes.
      if (!now.length || was.every((x) => x.a === undefined)) continue;
      const line = asNumbers(e.title, was);
      // A family that gave one number now has both adults and children, and the number doesn't say which.
      const unknownAges = split(now) && !split(was) && was.some((x) => x.a === 1);
      const groups = split(now) && split(was) ? [false, true].map((c) => [was.filter((x) => x.child === c), now.filter((x) => x.child === c)] as const) : [[was, now] as const];
      const unclear = named && groups.some(([o, n]) => {
        const yesCount = o.filter((x) => x.a === 1).length;
        return yesCount ? yesCount !== n.length : o.filter((x) => x.a !== undefined).length < n.length;
      });
      if (unknownAges || unclear || groups.some(([o, n]) => o.filter((x) => x.a === 1).length > n.length)) {
        cleared.push(line);
        asked = true;
        continue;
      }
      const written = new Map<string, number>();
      for (const [o, n] of groups) {
        const yesCount = o.filter((x) => x.a === 1).length;
        const answered = o.filter((x) => x.a !== undefined).length;
        n.forEach((x, i) => {
          if (i < answered) written.set(x.id, i < yesCount ? 1 : 0);
          else asked = true;
        });
      }
      for (const [id, a] of written) writes.push([id, e.slug, a]);
      // Said as the new places count it too, when that differs, so a split into adults and children the
      // places no longer have is never promised to carry over.
      const nowSaid = numbersSaid(now.map((x) => ({ child: x.child, a: written.get(x.id) })));
      kept.push(nowSaid === numbersSaid(was) ? line : `${line}, counted now as ${nowSaid}`);
    }
    // Matched on rev, so a reply the family saves while this import runs is left as they sent it.
    const theirs = 'EXISTS (SELECT 1 FROM households WHERE id = ? AND rev IS ?)';
    const out = [d.prepare(`DELETE FROM replies WHERE person_id IN (SELECT id FROM people WHERE household_id = ? AND plus_one_of IS NULL) AND ${theirs}`).bind(h.id, h.id, k.rev)];
    // D1 takes at most 100 values per statement.
    for (let i = 0; i < writes.length; i += 30) {
      const part = writes.slice(i, i + 30);
      out.push(d.prepare(`INSERT INTO replies (person_id, event, attending) SELECT * FROM (VALUES ${part.map(() => '(?, ?, ?)').join(', ')}) WHERE ${theirs}`).bind(...part.flat(), h.id, k.rev));
    }
    // That reply answered for the places the family had, so it may not fit the new ones, and nothing above
    // checked it. The family is asked to look it over, so a yes for a place that's gone isn't counted short.
    const askAgain = d.prepare(
      `UPDATE households SET needs_reconfirm = 1 WHERE id = ? AND rev IS NOT ?
         AND EXISTS (SELECT 1 FROM replies r JOIN people p ON p.id = r.person_id WHERE p.household_id = ? AND p.plus_one_of IS NULL)`,
    ).bind(h.id, k.rev, h.id);
    out.push(askAgain);
    return { stmts: out, cleanup: out[0], askAgain, entry: kept.length || cleared.length ? { id: h.id, name: h.name, kept, cleared, asked } : null };
  };
  const batch = opts.token || randomToken(12);
  const linkFor = (id: string, name: string, email: string, phone: string, expected: string | null) => {
    linkParts.push({
      make: async (tag) => {
        const code = opts.codeFor?.(id) ?? randomToken(16);
        const hash = await sha256(`link:${code}`);
        return { stmt: linkWrite(d, hash, id, expected, tag), reset: replySavesReset(d, id, hash), link: { id, name, email, phone, url: `${origin}/invitation/${code}` } };
      },
    });
  };

  for (const h of plan.households) {
    // Everything the import writes for one household is saved in one batch, so an Apply that stops between
    // batches never leaves a household half done, such as with its invitations cleared and not yet written
    // again, where a reply sent from its page would wipe the answers of the people it no longer shows.
    const householdStart = stmts.length;
    const existing = byId.get(h.id);
    if (!existing && h.status === 'uninvited') result.addedUninvited.push(h.name);
    else if (!existing) {
      result.added++;
      result.addedNames.push(h.name);
    }
    const was = listedIn.get(h.id) ?? [];
    // A household_id that comes back with none of its earlier people is a new household. Its old link, reply,
    // note and accommodations belong to the people who were in it, so none of them carry over. Someone taken
    // off earlier doesn't count as one of its people, so adding them back can't carry over another's note.
    // A whole household that was taken off counts everyone it had, so bringing it back as it was keeps its reply.
    const before = new Set(was.filter((p) => existing?.status !== 'invited' || p.status === 'invited').map((p) => p.id));
    // The same person_ids with none of the same names is most often another family given ids already used, like
    // a real household given the H001 of an example row. It starts over unless the host says it's the same
    // family with its names fixed, because otherwise the first family's link would open the second's reply.
    const kept = h.people.filter((m) => before.has(m.id));
    // A switch between named people and a family listed by size is reported on its own, with what carries over.
    const otherNames = !!existing && kept.length > 0 && !existing.headcount === !h.headcount && !kept.some((m) => {
      const a = nameWords(personById.get(m.id)!);
      const b = nameWords(m);
      return !a.size || !b.size || [...b].some((w) => a.has(w));
    });
    if (otherNames) result.newFamily.push({ id: h.id, name: h.name, was: existing!.name, kept: !!opts.keepFor?.includes(h.id) });
    const restart = !!existing && (!kept.length || (otherNames && !opts.keepFor?.includes(h.id)));
    if (restart && h.status === 'invited') result.restarted.push({ id: h.id, name: h.name });
    const comesBack = !!existing && existing.status !== 'invited' && h.status === 'invited' && !restart;
    if (comesBack) result.comingBack.push({ id: h.id, name: h.name });
    // A family listed by size that gets fewer places loses numbered places, not people who hold its link.
    const stillCounted = !!existing?.headcount && !!h.headcount;
    if (stillCounted && h.status === 'invited' && existing!.status === 'invited' && h.headcount! < existing!.headcount!) result.shrunk.push({ id: h.id, name: h.name, from: existing!.headcount!, to: h.headcount! });
    if (stillCounted && h.status === 'invited' && existing!.status === 'invited' && h.headcount! > existing!.headcount!) result.grown.push({ id: h.id, name: h.name, from: existing!.headcount!, to: h.headcount! });
    if (existing && !restart) {
      // Shown because nothing else in the preview would: a greeting that changes, or a phone number a spreadsheet turned into 1.56E+10.
      const changes: string[] = [];
      const say = (what: string, was: string | null, now: string | null) => (!was ? `${what} ${now} added` : !now ? `${what} ${was} taken off` : `${what} from ${was} to ${now}`);
      if (h.name !== existing.name) changes.push(`name from “${existing.name}” to “${h.name}”`);
      if (h.email !== null && (h.email || null) !== (existing.email || null)) changes.push(say('email', existing.email, h.email || null));
      if (h.phone !== null && (h.phone || null) !== (existing.phone || null)) changes.push(say('phone', existing.phone, h.phone || null));
      if (h.group !== null && (h.group || null) !== (existing.grouping || null)) changes.push(say('group', existing.grouping, h.group || null));
      if (changes.length) result.detailChanges.push({ id: h.id, name: h.name, changes });
    }
    for (const p of h.dropped) {
      if (stillCounted && /^Guest \d+$/.test(p.first)) placesDropped.add(p.id);
      else if (p.status === 'invited') add(leaving, h.id, p);
    }
    const continuing = !!existing && !restart && existing.status === 'invited' && h.status === 'invited';
    const changes = new Map<string, ImportResult['eventChanges'][number]>();
    for (const m of h.people) {
      const p = personById.get(m.id);
      if (p && p.household_id === h.id && p.status === 'invited' && m.status === 'uninvited') add(leaving, h.id, p);
      // Someone new to a household that already replied may need to answer, so the host sees who they are.
      const isNew = !p || (p.household_id === h.id && p.status !== 'invited');
      // A numbered place that comes back to a family listed by size is reported with its reply, below.
      const place = stillCounted && /^Guest \d+$/.test(m.first);
      if (existing && !restart && m.status === 'invited' && isNew && !place) {
        const earlier = p ? eventsOf(m).flatMap((slug) => {
          const a = answer.get(`${m.id}:${slug}`);
          return a === undefined ? [] : [`${site.events.find((e) => e.slug === slug)?.title ?? slug} ${a ? 'yes' : 'no'}`];
        }) : [];
        result.addedPeople.push({ id: m.id, name: fullName(m), household: h.name, earlier });
      }
      if (existing && !restart && m.status === 'invited' && p && p.household_id === h.id && !p.plus_one_of) {
        const was = p as Stored;
        if (m.isChild !== null && !h.headcount && !existing.headcount && m.isChild !== !!was.is_child) {
          const yesTo = eventsOf(m).filter((slug) => answer.get(`${m.id}:${slug}`) === 1).map((slug) => site.events.find((e) => e.slug === slug)?.title ?? slug);
          result.ageChanges.push({ id: m.id, name: fullName(m), household: h.name, to: m.isChild ? 'child' : 'adult', yesTo });
        }
        if (m.plusOnes !== null && m.plusOnes !== was.plus_ones) result.plusChanges.push({ id: m.id, name: fullName(m), household: h.name, from: was.plus_ones, to: m.plusOnes });
      }
      if (!continuing || m.status !== 'invited' || !p || p.household_id !== h.id || p.status !== 'invited' || p.plus_one_of) continue;
      const now = invitedNow.get(m.id) ?? new Set<string>();
      const after = new Set(eventsOf(m));
      for (const e of site.events) {
        const change = after.has(e.slug) && !now.has(e.slug) ? 'gains' : now.has(e.slug) && !after.has(e.slug) ? 'loses' : null;
        if (!change) continue;
        const a = answer.get(`${m.id}:${e.slug}`);
        const said = a === 1 ? 'yes' : a === 0 ? 'no' : null;
        const k = h.headcount ? `${e.slug}:${change}` : `${m.id}:${e.slug}`;
        const seen = changes.get(k);
        if (!seen) changes.set(k, { id: h.headcount ? h.id : m.id, name: h.headcount ? h.name : fullName(m), household: h.name, slug: e.slug, title: e.title, change, answered: said });
        else if (said === 'yes' || (said === 'no' && !seen.answered)) seen.answered = said;
      }
    }
    result.eventChanges.push(...changes.values());
    // How the stored link changes: cleared for an uninvited household, reset when a new one is made, otherwise kept.
    // A reset happens only while the link is still the one read above, so a link another run just saved survives.
    let mode: 'clear' | 'reset' | 'keep' = 'keep';
    if (h.status === 'invited') {
      // Only a fingerprint of each link is kept, so a household that comes back needs a fresh link to be sent.
      const fresh = !existing?.code_hash || existing.status !== 'invited' || restart;
      if (fresh) {
        mode = 'reset';
        freshIds.push(h.id);
      }
      if (fresh || opts.newLinksFor?.includes(h.id)) {
        result.newLinks++;
        linkFor(h.id, h.name, h.email ?? existing?.email ?? '', h.phone ?? existing?.phone ?? '', fresh ? null : existing!.code_hash);
      }
      const stays = new Set(h.people.filter((m) => m.status === 'invited').map((m) => m.id));
      if (existing && !restart && (leaving.has(h.id) || comesBack) && answererLeft(existing, stays)) clearFor(existing, stays);
    } else {
      mode = 'clear';
      if (existing?.status === 'invited') {
        closed++;
        result.closed.push({ id: h.id, name: h.name, replied: existing.coming !== null });
      }
    }
    // A column missing from the sheet leaves what's saved for it alone, so a trimmed copy can't wipe contacts.
    // A household left without a link is marked with this Apply, as the link it is about to get will be, so an
    // Apply that stops before that link is saved still has it found by New links for the import that didn't finish.
    const set = (v: string | null) => (v === null ? 0 : 1);
    stmts.push(d.prepare(
      `INSERT INTO households (id, name, code_hash, email, phone, grouping, status, headcount, is_test, link_batch) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name,
         code_hash = CASE WHEN ? = 'clear' THEN NULL WHEN ? = 'reset' AND households.code_hash IS ? THEN NULL ELSE households.code_hash END,
         link_batch = CASE WHEN ? = 'reset' AND households.code_hash IS ? THEN excluded.link_batch ELSE households.link_batch END,
         opened_at = CASE WHEN ? = 'reset' AND households.code_hash IS ? THEN NULL ELSE households.opened_at END,
         email = CASE WHEN ? THEN excluded.email ELSE households.email END, phone = CASE WHEN ? THEN excluded.phone ELSE households.phone END,
         grouping = CASE WHEN ? THEN excluded.grouping ELSE households.grouping END, status = excluded.status, headcount = excluded.headcount`,
    ).bind(
      h.id, h.name, h.email || null, h.phone || null, h.group || null, h.status, h.headcount, opts.isTest ? 1 : 0, mode === 'reset' ? batch : null,
      mode, mode, existing?.code_hash ?? null, mode, existing?.code_hash ?? null, mode, existing?.code_hash ?? null, set(h.email), set(h.phone), set(h.group),
    ));
    if (restart) {
      // A new rev makes any form still open from before stale, so it can't save over the new household. The
      // answers of the people it had go too, with the guests they named, as the preview says, so someone
      // listed again in it is asked rather than counted for what they said in the old household.
      stmts.push(...glued([
        d.prepare(
          'UPDATE households SET coming = NULL, access_note = NULL, note = NULL, changed_by = NULL, changed_by_id = NULL, needs_reconfirm = NULL, changed_at = NULL, opened_at = NULL, rev = ? WHERE id = ?',
        ).bind(randomToken(9), h.id),
        d.prepare('DELETE FROM replies WHERE person_id IN (SELECT id FROM people WHERE household_id = ?)').bind(h.id),
        d.prepare('DELETE FROM people WHERE household_id = ? AND plus_one_of IS NOT NULL').bind(h.id),
      ]));
    }
    // While a household stays off the list, each person keeps their own status, so the people who were invited
    // when it was removed are still known by the next import and download, and the name made from them holds.
    const keepStatus = !!existing && existing.status !== 'invited' && h.status !== 'invited' ? 1 : 0;
    h.people.forEach((m, i) => {
      result.people++;
      // A guest someone named stays only while that person may still bring that many. Someone who moves
      // loses their guests anyway, below. A sheet without the plus_ones_allowed column changes nobody's guests.
      const allowedIds = Array.from({ length: m.plusOnes ?? 0 }, (_, n) => `${m.id}-g${n + 1}`);
      const extra = movedAway.has(m.id) || m.plusOnes === null ? [] : (guestsOf.get(m.id) ?? []).filter((g) => !allowedIds.includes(g.id));
      if (extra.length) result.guestsRemoved.push(...extra.map((g) => ({ name: fullName(g), of: fullName(m), allowed: m.plusOnes ?? 0 })));
      // Matched against the new number as it's saved, not the guests read above, so a guest named in a reply
      // saved while this import runs is taken off too. Their answers go with them.
      const lowered = !movedAway.has(m.id) && m.plusOnes !== null && m.plusOnes < ((personById.get(m.id) as Stored | undefined)?.plus_ones ?? 0);
      if (extra.length || lowered) {
        stmts.push(d.prepare(`DELETE FROM people WHERE plus_one_of = ?${allowedIds.length ? ` AND id NOT IN (${allowedIds.map(() => '?').join(', ')})` : ''}`).bind(m.id, ...allowedIds));
      }
      const upsert = d.prepare(
        `INSERT INTO people (id, household_id, first, last, is_child, plus_ones, status, sort) VALUES (?, ?, ?, ?, COALESCE(?, 0), COALESCE(?, 0), ?, ?)
         ON CONFLICT(id) DO UPDATE SET household_id = excluded.household_id, first = excluded.first, last = excluded.last,
           is_child = COALESCE(?, people.is_child), plus_ones = COALESCE(?, people.plus_ones),
           status = CASE WHEN ? AND people.household_id = excluded.household_id THEN people.status ELSE excluded.status END, sort = excluded.sort`,
      ).bind(m.id, h.id, m.first, m.last, m.isChild === null ? null : m.isChild ? 1 : 0, m.plusOnes, m.status, i, m.isChild === null ? null : m.isChild ? 1 : 0, m.plusOnes, keepStatus);
      // A person who moves starts fresh in the new household: their old answers and named guests stay behind
      // and are cleared. That happens in the same batch as the move, because the old household's page can
      // still save answers for them until then, and those would come with them.
      if (movedAway.has(m.id)) {
        stmts.push(...glued([
          upsert,
          d.prepare('DELETE FROM replies WHERE person_id = ?').bind(m.id),
          d.prepare('DELETE FROM people WHERE plus_one_of = ?').bind(m.id),
        ]));
      } else stmts.push(upsert);
    });
    // Replies stay with the person, so someone added back to the sheet later finds their answers again.
    for (const p of h.dropped) {
      if (p.status === 'invited' && !placesDropped.has(p.id)) {
        result.removed++;
        result.removedNames.push(`${fullName(p)} (household ${h.id})`);
      }
      if (p.status !== 'uninvited') stmts.push(d.prepare("UPDATE people SET status = 'uninvited' WHERE id = ?").bind(p.id));
    }
    // A family listed by size answers as one, so its note stays the family's when the numbered place that last
    // answered goes. Only the credit to that place goes with it, since nobody holds that place any more.
    if (existing?.changed_by_id && placesDropped.has(existing.changed_by_id)) {
      stmts.push(d.prepare('UPDATE households SET changed_by = NULL, changed_by_id = NULL WHERE id = ? AND changed_by_id = ?').bind(h.id, existing.changed_by_id));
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
    if ((continuing || comesBack) && (existing!.headcount || h.headcount)) {
      const re = recount(h, existing!);
      if (re) {
        stmts.push(...glued(re.stmts));
        if (re.entry) result.recounted.push(re.entry);
        recountCleanups.set(re.cleanup, h.id);
        recountAsks.set(re.askAgain, { id: h.id, name: h.name });
        newRev.add(h.id);
      }
    }
    if (existing) {
      // A reply form is checked against the household's people and their invitations, so when the import
      // changes those, a form opened before it is refused rather than saved over what the import did. How
      // many guests someone may bring is left out, because a save checks that against what's saved already.
      const sig = (list: [string, string, number, string[]][]) => JSON.stringify(list.sort((a, b) => (a[0] < b[0] ? -1 : 1)));
      const before = sig((listedIn.get(h.id) ?? []).map((p) => [p.id, p.status, (p as Stored).is_child ? 1 : 0, [...(invitedNow.get(p.id) ?? [])].sort()]));
      const after = sig([
        ...h.people.map((m): [string, string, number, string[]] => [m.id, m.status, (m.isChild ?? !!(personById.get(m.id) as Stored | undefined)?.is_child) ? 1 : 0, eventsOf(m).sort()]),
        ...h.dropped.map((p): [string, string, number, string[]] => [p.id, 'uninvited', (p as Stored).is_child ? 1 : 0, []]),
      ]);
      if (before !== after || existing.status !== h.status || existing.headcount !== h.headcount) newRev.add(h.id);
    }
    // A form opened before this import is refused as soon as the household's part is saved, not only once all of it is.
    if (newRev.has(h.id)) stmts.push(d.prepare('UPDATE households SET rev = lower(hex(randomblob(9))) WHERE id = ?').bind(h.id));
    glued(stmts.slice(householdStart));
  }

  /**
   * The new names of households the sheet leaves out whose made name still names someone who moved out. They
   * are saved before the moves, so an Apply that stops between the two still ends with the name the preview
   * showed: run again, the name no longer matches the people it was made from, so it is left alone.
   */
  const renamedOutside = new Map<string, string>();
  const outsideRenames: D1PreparedStatement[] = [];
  // A household whose people all moved to other households would keep a working link to an empty invitation.
  for (const k of known) {
    if (k.status !== 'invited' || sheetIds.has(k.id)) continue;
    const stays = (listedIn.get(k.id) ?? []).filter((p) => p.status === 'invited' && !movedAway.has(p.id));
    if (stays.length) {
      if (leaving.has(k.id) && answererLeft(k, new Set(stays.map((p) => p.id)))) clearFor(k, new Set(stays.map((p) => p.id)));
      // A name the host typed stays. One the site made from the people follows the ones still in the household.
      const listedBefore = (listedIn.get(k.id) ?? []).filter((p) => p.status === 'invited');
      const nameNow = householdName(inNameOrder(stays), false, k.id);
      if (leaving.has(k.id) && !k.headcount && nameNow !== k.name && madeName(k.name, listedBefore, false, k.id)) {
        renamedOutside.set(k.id, nameNow);
        outsideRenames.push(d.prepare('UPDATE households SET name = ? WHERE id = ? AND name = ?').bind(nameNow, k.id, k.name));
        result.detailChanges.push({ id: k.id, name: nameNow, changes: [`name from “${k.name}” to “${nameNow}”`] });
      }
      // A household outside the sheet can still be given a new link when someone moved out of it.
      if (opts.newLinksFor?.includes(k.id)) {
        result.newLinks++;
        linkFor(k.id, k.name, k.email ?? '', k.phone ?? '', k.code_hash);
      }
      continue;
    }
    result.emptied.push({ id: k.id, name: k.name });
    stmts.push(d.prepare("UPDATE households SET status = 'uninvited', code_hash = NULL WHERE id = ?").bind(k.id));
  }
  for (const id of leaving.keys()) newRev.add(id);
  // Only a household that stays on the list with the same link is reported. One that restarts gets a new link anyway.
  const restartedIds = new Set(result.restarted.map((h) => h.id));
  // A household that starts over keeps none of its people's answers, so nobody in it is renamed with them.
  result.renames = result.renames.filter((r) => !restartedIds.has(personById.get(r.id)?.household_id ?? ''));
  const emptiedIds = new Set(result.emptied.map((e) => e.id));
  const cleared = new Set(clearNotes.map((c) => c.id));
  const lostIds = new Map<string, string[]>();
  for (const [id, people] of leaving) {
    const k = byId.get(id);
    const planned = plan.households.find((h) => h.id === id);
    if (!k || k.status !== 'invited' || restartedIds.has(id) || emptiedIds.has(id) || planned?.status === 'uninvited') continue;
    result.lostPeople.push({ id, name: planned?.name ?? renamedOutside.get(id) ?? k.name, who: people.map(fullName), noteCleared: cleared.has(id) });
    lostIds.set(id, people.map((p) => p.id));
  }
  // An import that stopped partway may have saved the moves but not shown who still holds a link. Those
  // households are kept from that run and named again, while the people who left are still out of them.
  const pending = JSON.parse((lRes.results[0] as { value?: string } | undefined)?.value ?? '[]') as { id: string; name: string; who: string[]; ids: string[] }[];
  for (const x of pending) {
    const id = newId.get(x.id) ?? x.id;
    const k = byId.get(id);
    const planned = plan.households.find((h) => h.id === id);
    if (!k || k.status !== 'invited' || lostIds.has(id) || restartedIds.has(id) || emptiedIds.has(id) || planned?.status === 'uninvited') continue;
    const staysIn = (pid: string) => {
      if (planned) return planned.people.some((m) => m.id === pid && m.status === 'invited');
      const p = personById.get(pid);
      return !!p && p.household_id === id && p.status === 'invited' && !movedAway.has(pid);
    };
    const out = x.ids.map((pid, i) => [pid, x.who[i]] as const).filter(([pid]) => !staysIn(pid));
    if (!out.length) continue;
    result.lostPeople.push({ id, name: planned?.name ?? k.name, who: out.map(([, who]) => who), noteCleared: false });
    lostIds.set(id, out.map(([pid]) => pid));
  }
  // The note clearing goes first, so it is saved no later than the moves it follows from. A run that stops
  // after the moves would otherwise never clear it, because the next run sees nobody leaving.
  const early: D1PreparedStatement[] = [];
  /** Each note clearing, by household, so the result names only the notes that were really cleared. */
  const clearing = new Map<D1PreparedStatement, string>();
  for (const c of clearNotes) {
    const writer = c.changed_by_id ? personById.get(c.changed_by_id) : undefined;
    if (c.note || c.access_note) result.clearedNotes.push({ id: c.id, name: plan.households.find((h) => h.id === c.id)?.name ?? c.name, by: writer ? fullName(writer) : c.changed_by ?? '', note: c.note, access: c.access_note });
    // A reply saved since this import began is left alone when someone who stays saved it, and cleared too when
    // one of the people leaving saved it. The household's page asks for its reply again, so an allergy written
    // by someone who left isn't lost without anyone noticing. The people leaving go in as one list, because D1
    // takes at most 100 values per statement and a household can be bigger than that.
    const out = notStaying.get(c.id) ?? [];
    const stmt = d.prepare(
      `UPDATE households SET note = NULL, access_note = NULL, changed_by = NULL, changed_by_id = NULL,
         needs_reconfirm = CASE WHEN note IS NOT NULL OR access_note IS NOT NULL THEN 1 ELSE needs_reconfirm END
       WHERE id = ? AND (rev IS ? OR changed_by_id IN (SELECT value FROM json_each(?)))`,
    ).bind(c.id, c.rev, JSON.stringify(out));
    clearing.set(stmt, c.id);
    early.push(stmt);
  }
  // Whether a household is coming follows the answers of the people still invited in it, so someone who
  // moved out or was taken off no longer decides it. A household with no answers left hasn't replied, and one
  // whose answers count again, because it or someone in it came back, has.
  const answers = `SELECT 1 FROM replies r JOIN people p ON p.id = r.person_id JOIN invitations i ON i.person_id = p.id AND i.event = r.event
    WHERE p.household_id = households.id AND p.status = 'invited' AND p.plus_one_of IS NULL`;
  stmts.push(d.prepare(`UPDATE households SET coming = CASE WHEN EXISTS (${answers} AND r.attending = 1) THEN 1 WHEN EXISTS (${answers}) THEN 0 ELSE NULL END WHERE coming IS NOT NULL OR EXISTS (${answers})`));
  // Last, because the note clearing and the recounts above only touch a household whose rev is still the one
  // read at the start. A form opened before this import is then refused, as one opened before another save is.
  for (const c of clearNotes) newRev.add(c.id);
  const revIds = [...newRev];
  for (let i = 0; i < revIds.length; i += 90) {
    const part = revIds.slice(i, i + 90);
    stmts.push(d.prepare(`UPDATE households SET rev = lower(hex(randomblob(9))) WHERE id IN (${part.map(() => '?').join(', ')})`).bind(...part));
  }

  const one = (n: number, a: string, b: string) => (n === 1 ? a : b);
  // A file Excel saved as "CSV (Comma delimited)" reads as plain text with nothing odd in it, except question
  // marks where a name's letters were. Applying it would greet those guests as "??? ???".
  const garbled = [...new Map([
    ...plan.renames.map((r) => [r.from, r.to]),
    ...plan.households.map((h) => [byId.get(h.id)?.name ?? '', h.name]),
  ].filter(([from, to]) => from && lettersLost(from, to)).map(([from, to]) => [`${from}\u0000${to}`, [from, to]] as const)).values()];
  if (garbled.length) {
    blockers.push(`${garbled.length === 1 ? 'A name comes' : `${garbled.length} names come`} back with question marks where ${garbled.length === 1 ? 'its' : 'their'} letters were, like “${garbled[0][0]}”, which this sheet has as “${garbled[0][1]}”. Excel does that when it saves a sheet as CSV (Comma delimited), which keeps only Western European letters. Save the sheet again as CSV UTF-8 and import that file. In Excel, that’s File, then Save As, then CSV UTF-8 (Comma delimited). If your copy shows the question marks too, download the guest list sheet again and make your changes there.`);
  }
  // A name new to the guest list has no saved name to compare, so one made only of question marks where its
  // letters were is caught on its own, as on a first import or for guests added to a downloaded sheet.
  const emptiedNames = new Map<number, string>();
  const unlike = (now: string, was: string | undefined) => questionMarkName(now) && normName(now) !== normName(was) && !(was && lettersLost(was, now));
  for (const h of plan.households) {
    const typed = h.people.find((m) => (m.cells.household_name ?? '').trim());
    if (typed && unlike(h.name, byId.get(h.id)?.name)) emptiedNames.set(typed.row, h.name);
    for (const m of h.people) {
      const p = personById.get(m.id);
      if (!emptiedNames.has(m.row) && (unlike(m.first, p?.first) || unlike(m.last, p?.last))) emptiedNames.set(m.row, fullName(m));
    }
  }
  // Letters only Excel's Western European set lacks come back as a question mark inside a word, like Ma?gorzata.
  const lostLetters = new Map<number, string>();
  const swapped = (now: string, was: string | undefined) => questionMarkLetter(now) && !questionMarkName(now) && normName(now) !== normName(was) && !(was && lettersLost(was, now));
  for (const h of plan.households) {
    const typed = h.people.find((m) => (m.cells.household_name ?? '').trim());
    if (typed && !emptiedNames.has(typed.row) && swapped(h.name, byId.get(h.id)?.name)) lostLetters.set(typed.row, h.name);
    for (const m of h.people) {
      const p = personById.get(m.id);
      if (!emptiedNames.has(m.row) && !lostLetters.has(m.row) && (swapped(m.first, p?.first) || swapped(m.last, p?.last))) lostLetters.set(m.row, fullName(m));
    }
  }
  if (lostLetters.size) {
    const at = [...lostLetters.keys()].sort((a, b) => a - b);
    blockers.push(`${rowList(at)} ${at.length === 1 ? 'has a name' : 'have names'} with a question mark where a letter should be, like “${lostLetters.get(at[0])}”. Excel writes names that way when it saves a sheet as CSV (Comma delimited), which keeps only Western European letters, so letters like ł, ễ or ă are lost. Save the sheet again as CSV UTF-8 and import that file. In Excel, that’s File, then Save As, then CSV UTF-8 (Comma delimited). If you typed the question mark yourself, take it out.`);
  }
  if (emptiedNames.size) {
    const at = [...emptiedNames.keys()].sort((a, b) => a - b);
    blockers.push(`${rowList(at)} ${at.length === 1 ? 'has a name' : 'have names'} made of question marks, like “${emptiedNames.get(at[0])}”. Excel writes names that way when it saves a sheet as CSV (Comma delimited), which keeps only Western European letters, so their letters aren’t in this file. Save the sheet again as CSV UTF-8 and import that file. In Excel, that’s File, then Save As, then CSV UTF-8 (Comma delimited). If you typed a question mark yourself for a name you don’t know yet, put a word there instead, like Guest, or leave last empty.`);
  }
  // A file saved in another encoding than UTF-8 reads with other letters in place of accented ones. The sheet
  // looks right in Excel, so only the names here show it. A name saved that way already is left to the host.
  const misread = new Map<number, string>();
  const changedTo = (now: string, was: string | undefined) => garbledName(now) && normName(now) !== normName(was);
  for (const h of plan.households) {
    const typed = h.people.find((m) => (m.cells.household_name ?? '').trim());
    if (typed && changedTo(h.name, byId.get(h.id)?.name)) misread.set(typed.row, h.name);
    for (const m of h.people) {
      const p = personById.get(m.id);
      if (!misread.has(m.row) && (changedTo(m.first, p?.first) || changedTo(m.last, p?.last))) misread.set(m.row, fullName(m));
    }
  }
  if (misread.size) {
    const at = [...misread.keys()].sort((a, b) => a - b);
    blockers.push(`${rowList(at)} ${at.length === 1 ? 'has a name' : 'have names'} whose accented letters came out garbled, like “${misread.get(at[0])}”. That happens when a file isn’t saved as CSV UTF-8, as with Excel for Mac’s Comma Separated Values, or when part of it was pasted in from another file. Save the sheet again as CSV UTF-8 and import that file. In Excel, that’s File, then Save As, then CSV UTF-8 (Comma delimited).`);
  }
  // The reply form refuses an email like ada@example or a phone number too short to call. Here the host typed
  // them, so they import, but a mail merge or a text to that household would fail without anyone noticing.
  const unreachable: string[] = [];
  for (const h of plan.households) {
    if (h.email && !fullEmail(h.email)) unreachable.push(`${h.name} (household ${h.id}), email “${h.email}”`);
    if (h.phone && !phoneDigits(h.phone)) unreachable.push(`${h.name} (household ${h.id}), phone “${h.phone}”`);
  }
  if (unreachable.length) {
    const shown = unreachable.length > 12 ? `${unreachable.slice(0, 12).join('; ')} and ${unreachable.length - 12} more` : unreachable.join('; ');
    problems.push(`${unreachable.length === 1 ? 'This contact looks' : 'These contacts look'} incomplete, so an email or text sent to ${unreachable.length === 1 ? 'it' : 'them'} may not arrive: ${shown}. An email needs a name, an @ and a full domain, like name@example.com, and a phone number needs at least 7 digits. Fix ${unreachable.length === 1 ? 'it' : 'them'} in the sheet and import again. Everything else imports either way.`);
  }
  // A sheet whose ids a spreadsheet changed, such as 1-1 turned into a date, matches none of the saved people,
  // so most households would start over and every link sent so far would stop working.
  const alreadyListed = plan.households.filter((h) => (listedIn.get(h.id) ?? []).length > 0).length;
  const byIds = result.restarted.filter((r) => !result.newFamily.some((f) => f.id === r.id));
  if (byIds.length >= 3 && byIds.length * 2 > alreadyListed) {
    blockers.push(`${byIds.length} of the ${alreadyListed} households in this sheet that are already on the guest list would start over, because none of their people match the ones saved. Each would lose its reply and note, and the personal link it has would stop working. That usually means a spreadsheet changed the ids, for example turning 1-1 into a date or 001 into 1. Use the ids from your last import. Download the guest list sheet on the Guest list page to get them.`);
  }
  // A names column sorted on its own, or pasted a row off, gives most households names none of their people had.
  const renamedAll = result.newFamily.filter((f) => !f.kept);
  if (renamedAll.length >= 3 && renamedAll.length * 2 > alreadyListed) {
    blockers.push(`${renamedAll.length} of the ${alreadyListed} households in this sheet that are already on the guest list have none of the names they had, like household ${renamedAll[0].id}, which was ${renamedAll[0].was} and is now ${renamedAll[0].name}. That usually means the first or last column was sorted or pasted on its own, apart from the ids. Each would start over as another family, with its reply and note cleared and its personal link stopped. Fix the names in the sheet, or start from the guest list sheet you can download on the Guest list page.`);
  }
  // The same mistake can show up as moves: the household ids changed while the person ids stayed, in a way
  // that isn't one whole household renamed, so each person would land in a household they weren't in.
  const listedPeople = plan.households.reduce((n, h) => n + h.people.filter((m) => personById.get(m.id) && !personById.get(m.id)!.plus_one_of).length, 0);
  if (plan.moves.length >= 5 && plan.moves.length * 2 > listedPeople) {
    blockers.push(`${plan.moves.length} of the ${listedPeople} people in this sheet who are already on the guest list would move to another household. Each would lose their answers, and a household left with nobody would lose its link. That usually means the household_id column changed, for example 001 turned into 1. Use the household ids from your last import. Download the guest list sheet on the Guest list page to get them.`);
  }
  if (result.removed) {
    const what = opts.preview ? 'will be' : one(result.removed, 'was', 'were');
    problems.push(`${plural(result.removed, 'person who is', 'people who are')} no longer in this sheet ${what} taken off the guest list: ${result.removedNames.join(', ')}.`);
  }
  if (closed) {
    const what = opts.preview ? 'will stop working' : one(closed, 'no longer works', 'no longer work');
    const who = result.closed.map((c) => `${c.name} (household ${c.id}, ${c.replied ? 'had replied' : 'no reply yet'})`).join(', ');
    problems.push(`${plural(closed, 'household is', 'households are')} marked uninvited in this sheet, so ${one(closed, 'its link', 'their links')} ${what}: ${who}.`);
  }
  if (result.keptColumns.length) problems.push(`The sheet has no ${result.keptColumns.join(', ')} column, so what’s saved for ${result.keptColumns.length === 1 ? 'it' : 'them'} stays as it is.`);
  // A household_id a spreadsheet changed, such as 003 turned into 3, would add the household a second time.
  const twins: string[] = [];
  for (const h of plan.households) {
    if (byId.has(h.id) || h.status !== 'invited') continue;
    const twin = known.find((k) => k.status === 'invited' && !sheetIds.has(k.id) && !emptiedIds.has(k.id) && normName(k.name) === normName(h.name));
    if (twin) {
      twins.push(`${h.id} and ${twin.id}`);
      problems.push(`${h.name} (household ${h.id}) is new to the guest list, but household ${twin.id} has the same name, is still invited and isn’t in this sheet. If they’re one household, give it the household_id ${twin.id}. Otherwise it’s added a second time, with its own link, and both count.`);
    }
  }
  // Most new households sharing a name with one left out of the sheet is a sheet whose ids a spreadsheet changed,
  // and applying it would count each of those households twice, with no way back but Erase one at a time.
  const newInvited = plan.households.filter((h) => !byId.has(h.id) && h.status === 'invited').length;
  if (twins.length >= 3 && twins.length * 2 > newInvited) {
    blockers.push(`${twins.length} of the ${newInvited} households new to the guest list have the same name as a household that’s still invited and isn’t in this sheet, like households ${twins[0]}. Applying it would add each of them a second time, with its own link, and count them twice. That usually means a spreadsheet changed the ids, for example turning 001 into 1 or 1-1 into a date. Use the ids from your last import. Download the guest list sheet on the Guest list page to get them.`);
  }
  // Two households in the sheet with one name, or with one email and a last name in common, are most often one
  // family listed twice, as when both sides' lists are pasted together. Each would get a link and count. Only a
  // pair with a household new to the list is named, because two already on it were seen at an earlier import.
  // Grouped by name and by email first, because comparing every pair would take too long on a long guest list.
  const inSheet = plan.households.filter((h) => h.status === 'invited').map((h) => ({
    h, name: normName(h.name), email: normEmail(h.email ?? byId.get(h.id)?.email ?? ''), lasts: new Set(h.people.map((m) => normName(m.last)).filter(Boolean)),
  }));
  const pairs = new Map<string, [typeof inSheet[number], typeof inSheet[number]]>();
  for (const by of ['name', 'email'] as const) {
    const groups = new Map<string, typeof inSheet>();
    for (const x of inSheet) if (x[by]) groups.set(x[by], [...(groups.get(x[by]) ?? []), x]);
    // Dozens of households under one email, like the host's own, are a choice, not one family listed twice.
    for (const group of [...groups.values()].filter((g) => g.length <= 12)) {
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) pairs.set(`${group[i].h.id}\u0000${group[j].h.id}`, [group[i], group[j]]);
      }
    }
  }
  const doubles: string[] = [];
  for (const [a, b] of pairs.values()) {
    if (byId.has(a.h.id) && byId.has(b.h.id)) continue;
    const sameName = a.name === b.name;
    const sameEmail = !!a.email && a.email === b.email && [...a.lasts].some((w) => b.lasts.has(w));
    if (sameName || sameEmail) doubles.push(`Households ${a.h.id} (${a.h.name}) and ${b.h.id} (${b.h.name}) have ${sameName && sameEmail ? 'the same name and email' : sameName ? 'the same name' : 'the same email and last name'}.`);
  }
  if (doubles.length) {
    const shown = doubles.length > 8 ? [...doubles.slice(0, 8), `There ${doubles.length - 8 === 1 ? 'is 1 more pair' : `are ${doubles.length - 8} more pairs`} like that.`] : doubles;
    problems.push(`${doubles.length === 1 ? 'Two households' : 'Some households'} in this sheet may be one family listed twice. ${shown.join(' ')} If ${doubles.length === 1 ? 'they’re' : 'a pair is'} one household, give all its people one household_id. Otherwise each gets its own personal link, and both count.`);
  }
  if (known.some((k) => k.status === 'invited' && !sheetIds.has(k.id) && !emptiedIds.has(k.id))) problems.push('Households not in this sheet are left as they are. Use Remove on the guest list to take one off.');

  // Everything the preview tells the host, in a fixed order. A choice made on the Apply form, like a new link
  // for a household someone left, isn't part of it, so checking one doesn't count as a change.
  // What is saved now for the sheet's households is part of it too, so Apply from an older tab can't put back
  // an email, an invitation or a plus-one that another import changed since this preview.
  // So are the marks Delete everything and Erase change. Once either has run, the list can look the way an
  // older preview saw it again, empty or without the erased household, and that preview must not bring them back.
  const stored = plan.households.map((h) => {
    const k = byId.get(h.id);
    return k && [k.name, k.status, k.email, k.phone, k.grouping, k.headcount,
      (listedIn.get(h.id) ?? []).map((p) => [p.id, p.first, p.last, p.status, (p as Stored).is_child, (p as Stored).plus_ones, [...(invitedNow.get(p.id) ?? [])].sort()])];
  });
  // The households outside the sheet are part of it too. The warning about a new household with the same name
  // as one already invited is read from them, so an import from a second tab that adds that household meanwhile
  // must send the host back to a preview that warns, not let this one add the family a second time.
  const elsewhere = known.filter((k) => !sheetIds.has(k.id)).sort((a, b) => (a.id < b.id ? -1 : 1)).map((k) => [k.id, k.name, k.status, k.email, k.phone, k.grouping, k.headcount,
    (listedIn.get(k.id) ?? []).map((p) => [p.id, p.first, p.last, p.status, [...(invitedNow.get(p.id) ?? [])].sort()])]);
  result.plan = (await sha256(JSON.stringify([
    elsewhere,
    plan.households.map((h) => [h.id, h.name, h.status, h.email, h.phone, h.group, h.headcount,
      h.people.map((m) => [m.id, m.first, m.last, m.status, m.isChild, m.plusOnes, eventsOf(m)])]),
    stored, deletedMark, erasedMark, result.removedNames, result.addedNames, result.addedUninvited, result.addedPeople, result.moves, result.renames, result.householdRenames, result.toCounted, result.restarted, result.newFamily,
    result.emptied, result.lostPeople, result.clearedNotes, result.shrunk, result.grown, result.recounted, result.closed, result.detailChanges, result.eventChanges, result.ageChanges, result.plusChanges, result.comingBack, result.guestsRemoved,

    result.invited, result.keptColumns, freshIds, closed,
  ]))).slice(0, 32);
  if (opts.preview || blockers.length) return result;
  if (opts.token && tRes.results.length) {
    result.refused = 'applied';
    return result;
  }
  if (opts.expectDeleted !== undefined && opts.expectDeleted !== result.deletedMark) {
    result.refused = 'deleted';
    return result;
  }
  if (opts.expectPlan !== undefined && opts.expectPlan !== result.plan) {
    result.refused = 'changed';
    return result;
  }
  if (opts.token) stmts.push(d.prepare("INSERT INTO settings (key, value) VALUES (?, datetime('now')) ON CONFLICT(key) DO NOTHING").bind(`${APPLIED}${opts.token}`));
  // Kept until every part is saved, so a run that stops partway still names these households next time.
  const lostNow = result.lostPeople.map((h) => ({ id: h.id, name: h.name, who: h.who, ids: lostIds.get(h.id) ?? [] }));
  const setPending = d.prepare(`INSERT INTO settings (key, value) VALUES ('${PENDING_LOST}', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(JSON.stringify(lostNow));
  const all = [...repairs, ...(lostNow.length ? [setPending] : []), ...renameStmts, ...early, ...outsideRenames, ...stmts];
  if (lostNow.length || pending.length) all.push(d.prepare(`DELETE FROM settings WHERE key = '${PENDING_LOST}'`));
  if (linkParts.length && opts.markUnshown) {
    result.unshown = [`${UNSHOWN}${batch}`];
    all.push(markUnshown(d, result.unshown[0]));
  }
  const skippedNames: string[] = [];
  /** Households whose note a reply from someone who stays saved while this import ran, so it wasn't cleared. */
  const notCleared = new Set<string>();
  /** Families listed by size that replied while this import ran, so their answers weren't recounted, and those asked again for it. */
  const notRecounted = new Set<string>();
  const askedLate = new Map<string, string>();

  // Each batch runs as one transaction. A list too long for one batch goes in parts. If a part fails,
  // importing the same sheet again finishes the job, because every statement is safe to repeat.
  result.previewOnly = false;
  // Fails the whole batch it starts once Delete everything has run since this import read the guest list, so
  // the rest of the import can't bring guests back after the host was told everything was deleted.
  const notDeleted = d.prepare(`INSERT INTO settings (key, value) SELECT '${DELETED}', NULL WHERE (SELECT value FROM settings WHERE key = '${DELETED}') IS NOT ?`).bind(deletedMark);
  // The same for an Erase, which would otherwise see the household it erased written back, invited, with no link.
  const notErased = d.prepare(`INSERT INTO settings (key, value) SELECT '${ERASED}', NULL WHERE (SELECT value FROM settings WHERE key = '${ERASED}') IS NOT ?`).bind(erasedMark);
  // The same for any other change to the guest list, such as a Remove or a second Apply. The first part this
  // import saves sets a mark of its own, so its later parts check for that one.
  const ownMark = randomToken(9);
  const notChanged = d.prepare(`INSERT INTO settings (key, value) SELECT '${LIST_VERSION}', NULL WHERE (SELECT value FROM settings WHERE key = '${LIST_VERSION}') IS NOT ? AND (SELECT value FROM settings WHERE key = '${LIST_VERSION}') IS NOT ?`).bind(versionMark, ownMark);
  const guards = [notDeleted, notErased, notChanged, newVersion(d, ownMark)];
  /** The part of the new links being saved, until the database answers for it. */
  let unsureTag: string | null = null;
  /** How many batches were saved, so a stop before the first one can say that nothing was. */
  let saved = 0;
  try {
    const runs: D1PreparedStatement[][] = [];
    for (const x of all) {
      if (joined.has(x) && runs.length) runs[runs.length - 1].push(x);
      else runs.push([x]);
    }
    const batches: D1PreparedStatement[][] = [];
    for (const run of runs) {
      const last = batches[batches.length - 1];
      if (last && last.length + run.length <= BATCH_LIMIT) last.push(...run);
      else batches.push([...run]);
    }
    for (const b of batches) {
      const done = (await d.batch([...guards, ...b])).slice(guards.length);
      saved++;
      b.forEach((x, j) => {
        if (clearing.has(x) && !done[j]?.meta.changes) notCleared.add(clearing.get(x)!);
        if (recountCleanups.has(x) && !done[j]?.meta.changes) notRecounted.add(recountCleanups.get(x)!);
        if (recountAsks.has(x) && done[j]?.meta.changes) askedLate.set(recountAsks.get(x)!.id, recountAsks.get(x)!.name);
      });
    }
    // Each link goes with the reset of its household's reply saves, so two statements for each. Each part has
    // its own mark, saved with its links, because a save that runs out of time may still finish. Only the
    // marks of parts that answered are taken off, so links nobody saw are still found by the recovery.
    for (let i = 0; i < linkParts.length; i += LINKS_PER_BATCH) {
      const tag = `${batch}.${i}`;
      const part = await Promise.all(linkParts.slice(i, i + LINKS_PER_BATCH).map((x) => x.make(tag)));
      const mark = opts.markUnshown ? [markUnshown(d, `${UNSHOWN}${tag}`)] : [];
      unsureTag = tag;
      const done = (await d.batch([...guards, ...mark, ...part.flatMap((x) => [x.stmt, x.reset])])).slice(guards.length + mark.length);
      unsureTag = null;
      saved++;
      if (opts.markUnshown) result.unshown!.push(`${UNSHOWN}${tag}`);
      part.forEach((x, j) => {
        if (done[2 * j]?.meta.changes) result.links.push(x.link);
        else {
          result.linksSkipped++;
          skippedNames.push(x.link.name);
        }
      });
    }
  } catch (err) {
    console.error('Guest list import stopped partway', scrubbed(err));
    result.stopped = true;
    // A part of the links that ran out of time may have been saved after all. Its households are found by
    // the link they now hold, and the page offers them to the recovery.
    const unsure = unsureTag === null ? false
      : await d.prepare('SELECT 1 AS x FROM households WHERE link_batch = ? LIMIT 1').bind(unsureTag).first().then((x) => !!x, () => null);
    result.linksUnsure = unsure !== false;
    const now = await d.prepare(`SELECT value FROM settings WHERE key = '${DELETED}'`).first<{ value: string }>().catch(() => null);
    const erased = await d.prepare(`SELECT value FROM settings WHERE key = '${ERASED}'`).first<{ value: string }>().catch(() => null);
    const version = await d.prepare(`SELECT value FROM settings WHERE key = '${LIST_VERSION}'`).first<{ value: string }>().catch(() => null);
    const byDelete = !!now && now.value !== deletedMark;
    const byErase = !!erased && erased.value !== erasedMark;
    const byChange = !!version && version.value !== versionMark && version.value !== ownMark;
    // Each of these three stops fails the whole batch it is in, so a stop at the first batch saved nothing at all.
    result.nothingSaved = !saved && (byDelete || byErase || byChange);
    const rest = saved ? 'the rest of it wasn’t saved' : 'nothing from this import was saved';
    if (byDelete) problems.unshift(`Delete everything was used on the Settings page while this import was saving, so ${rest}, and the guest list stays empty. If you want the guest list back, import the sheet again.`);
    else if (byErase) problems.unshift(`A household or a person was erased while this import was saving, so ${rest}${result.links.length ? '. The personal links below were saved and work now, so keep them' : ''}. Take whoever was erased out of the sheet, then import it again${saved ? ' to finish' : ''}. Left in, they’re added again as new.`);
    else if (byChange) problems.unshift(`The guest list changed while this import was saving, from another tab or by someone else signed in as admin, so ${rest}${result.links.length ? '. The personal links below were saved and work now, so keep them' : ''}. Import the same sheet again to see what’s left to change, then apply it.`);
    else if (result.linksUnsure) problems.unshift(`The import stopped partway while it was saving new personal links${result.links.length ? '. The personal links below were saved and work now, so keep them' : ''}. ${unsure ? 'Others were' : 'Others may have been'} saved without showing here, so nobody has them yet. Import the same sheet again to finish, then use New links for the import that didn’t finish, below, so those households get links you can see.`);
    else problems.unshift(`The import stopped partway${result.links.length ? '. The personal links below were saved and work now, so keep them' : ', before any new personal link was saved'}. Import the same sheet again to finish.`);
  }
  if (notRecounted.size || askedLate.size) {
    result.recounted = [
      ...result.recounted.filter((r) => !notRecounted.has(r.id) && !askedLate.has(r.id)),
      ...[...askedLate].map(([id, name]) => ({ id, name, kept: [], cleared: [], asked: true, late: true })),
    ];
  }
  if (notCleared.size) {
    result.clearedNotes = result.clearedNotes.filter((c) => !notCleared.has(c.id));
    for (const h of result.lostPeople) if (notCleared.has(h.id)) h.noteCleared = false;
  }
  if (result.linksSkipped) problems.push(`${plural(result.linksSkipped, 'household’s new link wasn’t', 'households’ new links weren’t')} saved, because another import or a New link changed ${one(result.linksSkipped, 'it', 'them')} at the same moment: ${skippedNames.join(', ')}. ${one(result.linksSkipped, 'That household has', 'Those households have')} the link the other one made. If nobody has that link, use New link beside ${one(result.linksSkipped, 'it', 'each of them')} on the guest list below.`);
  return result;
}

/** Starts a household's count of reply saves fresh, once it holds the new link `hash`, as every new link does. */
const replySavesReset = (d: D1Database, householdId: string, hash: string) =>
  d.prepare('DELETE FROM attempts WHERE bucket = ? AND EXISTS (SELECT 1 FROM households WHERE id = ? AND code_hash = ?)').bind(replySaves(householdId), householdId, hash);

/**
 * What the host was shown when asked to Remove or Erase, carried by the question's page. After an Erase or a
 * Remove, an import can give the same id to another family, or bring the household back with a new link that
 * went out. An old question page sent again, or a co-host's tab left open, must not act on whoever holds the id
 * now, so the answer is refused when this differs.
 */
export async function householdMark(id: string): Promise<string | null> {
  const d = db();
  const [h, p] = await d.batch([
    d.prepare('SELECT name, status, code_hash FROM households WHERE id = ?').bind(id),
    d.prepare('SELECT id, first, last, plus_one_of FROM people WHERE household_id = ? ORDER BY id').bind(id),
  ]);
  const row = (h.results as { name: string; status: string; code_hash: string | null }[])[0];
  if (!row) return null;
  const people = (p.results as { id: string; first: string; last: string; plus_one_of: string | null }[]).map((x) => [x.id, x.first, x.last, x.plus_one_of]);
  return (await sha256(JSON.stringify(['household', id, row.name, row.status, row.code_hash, people]))).slice(0, 32);
}

/** The same for one person about to be erased, whose person_id an import can give to someone else. */
export async function personMark(id: string): Promise<string | null> {
  const p = await db().prepare('SELECT household_id, first, last, plus_one_of FROM people WHERE id = ?').bind(id)
    .first<{ household_id: string; first: string; last: string; plus_one_of: string | null }>();
  return p ? (await sha256(JSON.stringify(['person', id, p.household_id, p.first, p.last, p.plus_one_of]))).slice(0, 32) : null;
}

/**
 * Each Remove or Erase question carries a one-time mark, saved with the change it confirms. A refresh or the
 * Back button sends the answer again, which would otherwise act a second time on whatever holds the id by then.
 * The marks stay through Delete everything, because that is when ids are most likely to be used again.
 */
const CONFIRMED = 'confirmed:';
const confirmedBefore = async (token: string) => !!token && !!(await db().prepare('SELECT 1 AS x FROM settings WHERE key = ?').bind(`${CONFIRMED}${token}`).first());
// A plain insert, so a second request with the same mark fails its whole batch and changes nothing.
const useConfirmToken = (d: D1Database, token: string) => d.prepare("INSERT INTO settings (key, value) VALUES (?, datetime('now'))").bind(`${CONFIRMED}${token}`);
/** The answer to a Remove or Erase question: the mark from householdMark or personMark, and the page's one-time mark. */
export type Confirmation = { mark: string; token: string };
/** Why a confirmed Remove or Erase changed nothing: it was done already, the id is gone, or it holds something else now. */
export type NotConfirmed = 'done' | 'gone' | 'changed';
async function notConfirmed(check: Confirmation | undefined, mark: () => Promise<string | null>): Promise<NotConfirmed | null> {
  if (!check) return null;
  if (await confirmedBefore(check.token)) return 'done';
  const now = await mark();
  if (!now) return 'gone';
  return now === check.mark ? null : 'changed';
}
/** Runs a confirmed change with its one-time mark, and reports a second request that got there first as done. */
async function confirmedBatch(d: D1Database, stmts: D1PreparedStatement[], check: Confirmation | undefined) {
  const token = check?.token ?? '';
  try {
    return await d.batch([...(token ? [useConfirmToken(d, token)] : []), ...stmts]);
  } catch (err) {
    if (await confirmedBefore(token)) return null;
    throw err;
  }
}

/**
 * Takes a household off the guest list. Its link stops working and it no longer counts, but its people and
 * replies stay, so importing its rows again brings it back. With `check`, only while the household is still the
 * one the host was asked about.
 */
export async function removeHousehold(id: string, check?: Confirmation): Promise<NotConfirmed | null> {
  const refused = await notConfirmed(check, () => householdMark(id));
  if (refused) return refused;
  const d = db();
  const done = await confirmedBatch(d, [
    d.prepare("UPDATE households SET status = 'uninvited', code_hash = NULL WHERE id = ?").bind(id),
    newVersion(d),
  ], check);
  return done ? null : 'done';
}

/**
 * A new link for one household. The old one stops working, and "Personal link opened" starts over. So does the
 * day's count of the household's reply saves (takeReplySave in auth.ts), because
 * someone holding a forwarded link may have used them all up, and the family with the new link must be able to reply.
 */
export async function newLink(householdId: string, origin: string, token = '', mark?: string): Promise<string | null> {
  if (await linksMade(token)) throw new LinksMadeAlready();
  const code = randomToken(16);
  const hash = await sha256(`link:${code}`);
  const d = db();
  // With `mark`, from householdMark when the host was asked, the link is replaced only while it is still the one
  // the question was about. Two hosts answering one "my link doesn't work" message would otherwise each send a
  // link, and the first one sent would already be dead.
  let held: { code_hash: string | null } | null = null;
  if (mark !== undefined) {
    held = await d.prepare("SELECT code_hash FROM households WHERE id = ? AND status = 'invited'").bind(householdId).first<{ code_hash: string | null }>();
    if (!held) return null;
    if ((await householdMark(householdId)) !== mark) throw new LinkChanged();
  }
  const [res] = await d.batch([
    d.prepare(`UPDATE households SET code_hash = ?, opened_at = NULL, link_batch = NULL WHERE id = ? AND status = 'invited'${held ? ' AND code_hash IS ?' : ''}`).bind(hash, householdId, ...(held ? [held.code_hash] : [])),
    replySavesReset(d, householdId, hash),
    newVersion(d),
    ...(token ? [useLinksToken(d, token)] : []),
  ]).catch(async (err) => {
    if (await linksMade(token)) throw new LinksMadeAlready();
    throw err;
  });
  if (!res.meta.changes && held && await d.prepare("SELECT 1 AS x FROM households WHERE id = ? AND status = 'invited'").bind(householdId).first()) throw new LinkChanged();
  return res.meta.changes ? `${origin}/invitation/${code}` : null;
}
/** Thrown when a household's link changed after the host was asked about a new one, so that link stays. */
export class LinkChanged extends Error {}
/**
 * A short mark of a household's link as a question page showed it, so the answer can tell when the link changed
 * since. Made from the link's fingerprint, never the link, so the page holds nothing that opens anything.
 */
export const linkSeen = async (codeHash: string | null) => (await sha256(`seen:${codeHash ?? ''}`)).slice(0, 12);

/**
 * Each page that asks before making new links carries a one-time mark, saved with the first links it makes. A
 * refresh or a second press sends the same request again, and would otherwise replace links the host was just
 * shown, and may already have sent, with links nobody sees.
 */
const LINKS_MADE = 'links_made:';
const linksMade = async (token: string) => !!token && !!(await db().prepare('SELECT 1 AS x FROM settings WHERE key = ?').bind(`${LINKS_MADE}${token}`).first());
// A plain insert, so a second request with the same mark fails its whole batch and changes nothing.
const useLinksToken = (d: D1Database, token: string) => d.prepare("INSERT INTO settings (key, value) VALUES (?, datetime('now'))").bind(`${LINKS_MADE}${token}`);
/** Thrown when a page that makes new links was sent again, so the links it made the first time stay. */
export class LinksMadeAlready extends Error {}

/**
 * New links for every invited household that hasn't opened its link, for a links file that was lost or a
 * mail merge that sent the wrong links. With `preview`, it only lists them. A household that opens its link
 * meanwhile is skipped, so a link someone is using never stops working.
 * With `unshown`, only the households whose links an Apply saved but never showed, because it stopped first.
 * Links already sent that nobody has opened yet are left alone then. `stopped` says the database stopped
 * answering partway: the links returned were saved, and any others may have been saved unseen.
 * With `every`, every invited household gets a new link, opened or not, for a links file someone else saw.
 * `seen` holds the linkSeen mark the question showed for each household, as `mark:id`. A household whose link
 * changed since, like one a co-host just gave a new link and sent, keeps it.
 */
export async function newLinksForUnopened(origin: string, opts: { preview?: boolean; unshown?: boolean; every?: boolean; only?: string[]; seen?: string[]; token?: string } = {}) {
  const d = db();
  // An invited household with no link at all is always offered, because an Apply that stopped before saving
  // its link leaves nothing anyone could have been sent.
  const only = opts.unshown ? ` AND link_batch IN (SELECT substr(key, ${UNSHOWN.length + 1}) FROM settings WHERE key LIKE '${UNSHOWN}%')` : '';
  const unopened = opts.every ? '' : ` AND (code_hash IS NULL OR opened_at IS NULL${only})`;
  const { results } = await d.prepare(`SELECT id, name, email, phone, code_hash FROM households WHERE status = 'invited'${unopened} ORDER BY name`)
    .all<{ id: string; name: string; email: string | null; phone: string | null; code_hash: string | null }>();
  const links: ImportResult['links'] = [];
  // Only the households the host was shown, so one added or given a link since keeps the link it has.
  const shown = opts.only ? new Set(opts.only) : null;
  const seenBefore = opts.seen ? new Map(opts.seen.map((x) => [x.slice(x.indexOf(':') + 1), x.slice(0, x.indexOf(':'))])) : null;
  const marks = await Promise.all(results.map((h) => linkSeen(h.code_hash)));
  const chosen = results.map((h, i) => ({ ...h, seen: marks[i] })).filter((h) => (!shown || shown.has(h.id)) && (!seenBefore || seenBefore.get(h.id) === h.seen));
  let skipped = shown ? shown.size - chosen.length : 0;
  const households = chosen.map((h) => ({ id: h.id, name: h.name, seen: h.seen }));
  if (opts.preview) return { households, links, skipped, stopped: false, already: false };
  if (await linksMade(opts.token ?? '')) return { households, links, skipped: 0, stopped: false, already: true };
  // Each part is saved with a mark of its own, because a save that runs out of time may still finish. A part
  // that never answered keeps its mark, so its households are offered again rather than left with links
  // nobody saw. The parts that answered are shown below, so their marks go.
  const answered: string[] = [];
  let stopped = false;
  try {
    // Each link goes with the reset of its household's reply saves, so two statements for each.
    for (let i = 0; i < chosen.length; i += LINKS_PER_BATCH) {
      const tag = randomToken(12);
      const part = await Promise.all(chosen.slice(i, i + LINKS_PER_BATCH).map(async (h) => {
        const code = randomToken(16);
        const hash = await sha256(`link:${code}`);
        return {
          stmt: d.prepare(`UPDATE households SET code_hash = ?, opened_at = NULL, link_batch = ? WHERE id = ? AND status = 'invited'${opts.every ? '' : ' AND (code_hash IS NULL OR opened_at IS NULL)'} AND code_hash IS ?`).bind(hash, tag, h.id, h.code_hash),
          reset: replySavesReset(d, h.id, hash),
          link: { id: h.id, name: h.name, email: h.email ?? '', phone: h.phone ?? '', url: `${origin}/invitation/${code}` },
        };
      }));
      const once = i === 0 && opts.token ? [useLinksToken(d, opts.token)] : [];
      const done = (await d.batch([newVersion(d), markUnshown(d, `${UNSHOWN}${tag}`), ...once, ...part.flatMap((x) => [x.stmt, x.reset])])).slice(2 + once.length);
      answered.push(`${UNSHOWN}${tag}`);
      part.forEach((x, j) => (done[2 * j]?.meta.changes ? links.push(x.link) : skipped++));
    }
  } catch (err) {
    if (!answered.length && await linksMade(opts.token ?? '').catch(() => false)) return { households, links, skipped: 0, stopped: false, already: true };
    console.error('New links stopped partway', scrubbed(err));
    stopped = true;
  }
  // Once every part answered, every household those Applies left without a shown link has one now, so the
  // recovery's marks have done their job too. A household whose mark can't be taken off now is offered again.
  const clear = opts.unshown && !stopped ? d.prepare(`DELETE FROM settings WHERE key LIKE '${UNSHOWN}%'`) : null;
  for (let i = 0; !clear && i < answered.length; i += 90) {
    const some = answered.slice(i, i + 90);
    await d.prepare(`DELETE FROM settings WHERE key IN (${some.map(() => '?').join(', ')})`).bind(...some).run().catch(() => {});
  }
  if (clear) await clear.run().catch(() => {});
  return { households, links, skipped, stopped, already: false };
}

type Contact = { name: string; email: string | null; phone: string | null };
/**
 * Finds the household with the same email or phone as a shared-password reply, by the same rules that say two
 * replies are one guest's. Households are grouped by email and by the end of their phone number once, so a long
 * guest list and many replies stay quick to compare.
 */
function contactMatcher<H extends Contact>(households: H[]): (x: Contact) => H | null {
  const byEmail = new Map<string, H>();
  const byPhone = new Map<string, H[]>();
  for (const h of households) {
    if (normEmail(h.email)) byEmail.set(normEmail(h.email), h);
    const end = phoneDigits(h.phone).slice(-7);
    if (end) byPhone.set(end, [...(byPhone.get(end) ?? []), h]);
  }
  return (x) => (normEmail(x.email) ? byEmail.get(normEmail(x.email)) : undefined)
    ?? byPhone.get(phoneDigits(x.phone).slice(-7))?.find((h) => samePhone(h, x)) ?? null;
}

/**
 * The shared-password replies with the same email or phone as a household, the ones the Replies page shows as
 * "same email or phone as" it, so Erase can offer to delete them too. They hold the guest's name, contacts and
 * any accommodations they gave. A newer reply the Replies page counts in place of one of those, such as one
 * sent again from the same sign-in with only a short phone number, is offered too, because it is the one that
 * still counts and still carries the guest's name.
 */
export async function openRepliesOf(id: string): Promise<{ id: string; name: string; created_at: string }[]> {
  const d = db();
  const [h, o] = await d.batch([
    d.prepare('SELECT name, email, phone FROM households WHERE id = ?').bind(id),
    // Newest first, as markLatest reads them.
    d.prepare('SELECT id, name, email, phone, sign_in, created_at FROM open_replies ORDER BY created_at DESC, rowid DESC'),
  ]);
  const household = (h.results as Contact[])[0];
  if (!household) return [];
  const mine = contactMatcher([household]);
  const all = markLatest(o.results as (Contact & { id: string; created_at: string; sign_in: string | null })[]);
  const heads = new Set(all.filter((x) => mine(x)).map((x) => (x.replacedBy ?? x).id));
  return all.filter((x) => mine(x) || heads.has((x.replacedBy ?? x).id)).reverse().map((x) => ({ id: x.id, name: x.name, created_at: x.created_at }));
}

/**
 * Erases one household for good: its people, the guests they named, their answers, its note and contacts.
 * `openReplies` names shared-password replies to delete with it, from openRepliesOf.
 */
export async function deleteHousehold(id: string, openReplies: string[] = [], check?: Confirmation): Promise<NotConfirmed | null> {
  const refused = await notConfirmed(check, () => householdMark(id));
  if (refused) return refused;
  const d = db();
  const replyParts: D1PreparedStatement[] = [];
  // D1 takes at most 100 values per statement.
  for (let i = 0; i < openReplies.length; i += 90) {
    const part = openReplies.slice(i, i + 90);
    replyParts.push(d.prepare(`DELETE FROM open_replies WHERE id IN (${part.map(() => '?').join(', ')}) RETURNING created_at`).bind(...part));
  }
  const ran = await confirmedBatch(d, [
    ...replyParts,
    // An import that stopped partway keeps the names of households that lost someone, for the next run to show,
    // with who left each one. Someone who left another household for this one is named there, so they go too.
    d.prepare(`UPDATE settings SET value = (SELECT json_group_array(json_object('id', json_extract(j.value, '$.id'), 'name', json_extract(j.value, '$.name'),
        'who', json((SELECT json_group_array(json_extract(j.value, '$.who[' || k.key || ']')) FROM json_each(j.value, '$.ids') k WHERE k.value NOT IN (SELECT id FROM people WHERE household_id = ?))),
        'ids', json((SELECT json_group_array(k.value) FROM json_each(j.value, '$.ids') k WHERE k.value NOT IN (SELECT id FROM people WHERE household_id = ?)))))
      FROM json_each(settings.value) j WHERE json_extract(j.value, '$.id') IS NOT ?)
      WHERE key = '${PENDING_LOST}'`).bind(id, id, id),
    d.prepare('DELETE FROM replies WHERE person_id IN (SELECT id FROM people WHERE household_id = ?)').bind(id),
    d.prepare('DELETE FROM invitations WHERE person_id IN (SELECT id FROM people WHERE household_id = ?)').bind(id),
    d.prepare('DELETE FROM people WHERE household_id = ?').bind(id),
    d.prepare('DELETE FROM households WHERE id = ?').bind(id),
    d.prepare(`INSERT INTO settings (key, value) VALUES ('${ERASED}', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(randomToken(9)),
    newVersion(d),
  ], check);
  if (!ran) return 'done';
  const done = ran.slice(check?.token ? 1 : 0);
  // Their places go back to the counts across everyone, as when the host removes replies on the Replies page.
  const sentAt = done.slice(0, replyParts.length).flatMap((r) => (r.results as { created_at: string }[]).map((x) => x.created_at));
  if (sentAt.length) await giveBackOpenReplies(sentAt);
  return null;
}

/**
 * The household's name once person `id` is erased, for a person named in it, not a guest someone brought. A name
 * the site made from its people is made again without them. A name the host typed, like "Kim & Lee", stays as it
 * is unless `rebuild`, and `mentions` says when it holds a word of the erased person's name that nobody staying
 * has, so it would keep greeting the household with the name of someone who asked to be erased.
 */
function nameAfterErase(h: Household, listed: Person[], id: string, rebuild: boolean) {
  // The same people the guest list sheet makes the name from: those invited, or everyone when nobody is.
  const base = listed.filter((x) => x.status === 'invited').length ? listed.filter((x) => x.status === 'invited') : listed;
  const rest = base.filter((x) => x.id !== id);
  const rebuilt = householdName(inNameOrder(rest.length ? rest : listed.filter((x) => x.id !== id)), false, h.id);
  if (madeName(h.name, base, false, h.id)) return { name: rebuilt, rebuilt, mentions: false, typed: false };
  const p = listed.find((x) => x.id === id);
  const kept = new Set(listed.filter((x) => x.id !== id).flatMap((x) => [...nameWords(x)]));
  const own = p ? [...nameWords(p)].filter((w) => !kept.has(w)) : [];
  const words = nameWords({ first: h.name, last: '' });
  const mentions = own.some((w) => words.has(w)) && rebuilt !== h.name;
  return { name: mentions && rebuild ? rebuilt : h.name, rebuilt, mentions, typed: true };
}

/**
 * For the question before erasing one person: the name the household could take instead, when the name the host
 * typed for it holds the person's name. Null when the name needs no change, or the person can't be erased alone.
 */
export async function typedNameAfterErase(id: string): Promise<{ now: string; rebuilt: string } | null> {
  const d = db();
  const p = await d.prepare('SELECT id, household_id, plus_one_of FROM people WHERE id = ?').bind(id).first<Person>();
  if (!p || p.plus_one_of) return null;
  const h = await d.prepare('SELECT * FROM households WHERE id = ?').bind(p.household_id).first<Household>();
  if (!h || h.headcount) return null;
  const listed = (await d.prepare('SELECT id, household_id, first, last, plus_one_of, status FROM people WHERE household_id = ? AND plus_one_of IS NULL ORDER BY sort, id').bind(h.id).all<Person>()).results;
  if (listed.length < 2) return null;
  const after = nameAfterErase(h, listed, id, false);
  return after.mentions ? { now: h.name, rebuilt: after.rebuilt } : null;
}

/**
 * Erases one person for good, for a guest who asks to have their details deleted while the rest of their
 * household stays invited: their answers, the guests they named and those guests' answers. A guest someone
 * named can be erased on their own the same way. When they sent the household's last reply, the note and dietary
 * or access needs it carried go too, whoever wrote them first, and the household is asked to finish its reply again. A household name the site made from its people stops
 * naming them, and with `rebuildName` so does one the host typed with their name in it (nameAfterErase).
 * A place in a family listed by size holds no name, and the last person named in a household goes
 * with Erase for the whole household, so neither is erased here.
 */
export async function erasePerson(id: string, opts: { rebuildName?: boolean; check?: Confirmation } = {}): Promise<
  | { erased: { name: string; household: string; guest: boolean; guests: number; noteCleared: boolean; renamed: boolean; nameStill: boolean } }
  | { refused: 'gone' | 'place' | 'last' | 'done' | 'changed' }
> {
  const refused = await notConfirmed(opts.check, () => personMark(id));
  if (refused) return { refused };
  const d = db();
  const [pr, hr] = await d.batch([
    d.prepare('SELECT id, household_id, first, last, plus_one_of, status FROM people WHERE id = ?').bind(id),
    d.prepare('SELECT h.* FROM households h JOIN people p ON p.household_id = h.id WHERE p.id = ?').bind(id),
  ]);
  const p = (pr.results as Person[])[0];
  const h = (hr.results as Household[])[0];
  if (!p || !h) return { refused: 'gone' };
  const people = (await d.prepare('SELECT id, household_id, first, last, plus_one_of, status FROM people WHERE household_id = ? ORDER BY sort, id').bind(h.id).all<Person>()).results;
  const listed = people.filter((x) => !x.plus_one_of);
  if (!p.plus_one_of && h.headcount) return { refused: 'place' };
  if (!p.plus_one_of && listed.length < 2) return { refused: 'last' };
  const guests = people.filter((x) => x.plus_one_of === id);
  const gone = new Set([id, ...guests.map((g) => g.id)]);
  const stmts: D1PreparedStatement[] = [];
  let name = h.name;
  let noteCleared = false;
  let nameStill = false;
  let renamed = false;
  if (!p.plus_one_of) {
    const after = nameAfterErase(h, listed, id, !!opts.rebuildName);
    name = after.name;
    nameStill = after.mentions && name === h.name;
    renamed = after.typed && name !== h.name;
    // A reply saved before the site kept the answerer's id names them by first name only.
    const wrote = h.changed_by_id ? h.changed_by_id === id
      : !!h.changed_by && normName(h.changed_by) === normName(p.first) && !listed.some((x) => x.id !== id && normName(x.first) === normName(p.first));
    if (wrote) {
      noteCleared = !!(h.note || h.access_note);
      stmts.push(d.prepare(
        `UPDATE households SET note = NULL, access_note = NULL, changed_by = NULL, changed_by_id = NULL,
           needs_reconfirm = CASE WHEN note IS NOT NULL OR access_note IS NOT NULL THEN 1 ELSE needs_reconfirm END WHERE id = ?`,
      ).bind(h.id));
    }
  }
  const ids = [...gone];
  const marks = ids.map(() => '?').join(', ');
  const answers = `SELECT 1 FROM replies r JOIN people p ON p.id = r.person_id JOIN invitations i ON i.person_id = p.id AND i.event = r.event
    WHERE p.household_id = households.id AND p.status = 'invited' AND p.plus_one_of IS NULL`;
  stmts.push(
    d.prepare(`DELETE FROM replies WHERE person_id IN (${marks})`).bind(...ids),
    d.prepare(`DELETE FROM invitations WHERE person_id IN (${marks})`).bind(...ids),
    d.prepare(`DELETE FROM people WHERE id IN (${marks})`).bind(...ids),
    // A form opened before this is refused, so it can't write the person's answers back.
    d.prepare('UPDATE households SET name = ?, rev = lower(hex(randomblob(9))) WHERE id = ?').bind(name, h.id),
    d.prepare(`UPDATE households SET coming = CASE WHEN EXISTS (${answers} AND r.attending = 1) THEN 1 WHEN EXISTS (${answers}) THEN 0 ELSE NULL END WHERE id = ? AND coming IS NOT NULL`).bind(h.id),
    // An import that stopped partway keeps the names of people who left a household, for the next run to show.
    d.prepare(`UPDATE settings SET value = (SELECT json_group_array(json_object('id', json_extract(j.value, '$.id'), 'name', json_extract(j.value, '$.name'),
        'who', json((SELECT json_group_array(json_extract(j.value, '$.who[' || k.key || ']')) FROM json_each(j.value, '$.ids') k WHERE k.value IS NOT ?)),
        'ids', json((SELECT json_group_array(k.value) FROM json_each(j.value, '$.ids') k WHERE k.value IS NOT ?))))
      FROM json_each(settings.value) j)
      WHERE key = '${PENDING_LOST}'`).bind(id, id),
    // An import saving at this moment would otherwise write the person back.
    d.prepare(`INSERT INTO settings (key, value) VALUES ('${ERASED}', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(randomToken(9)),
    newVersion(d),
  );
  if (!(await confirmedBatch(d, stmts, opts.check))) return { refused: 'done' };
  return { erased: { name: fullName(p) || 'A guest', household: name, guest: !!p.plus_one_of, guests: guests.length, noteCleared, renamed, nameStill } };
}

/**
 * People taken off the guest list while their household stays on it, and guests someone named who no longer
 * count, so the host can see what is still saved about them and erase it. Removed households are listed apart.
 */
export async function peopleTakenOff() {
  const { results } = await db().prepare(
    `SELECT p.id, p.first, p.last, p.plus_one_of, h.id AS household_id, h.name AS household, b.first AS by_first, b.last AS by_last
     FROM people p JOIN households h ON h.id = p.household_id LEFT JOIN people b ON b.id = p.plus_one_of
     WHERE p.status != 'invited' AND h.status = 'invited' ORDER BY h.name, p.sort, p.id`,
  ).all<{ id: string; first: string; last: string; plus_one_of: string | null; household_id: string; household: string; by_first: string | null; by_last: string | null }>();
  return results;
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
    d.prepare("DELETE FROM settings WHERE key LIKE 'address:%'"),
    // An import that stopped partway can leave guests' names here. Each Apply's random token stays, under
    // import_applied:, so an Apply page sent again afterwards is refused instead of bringing the guests back.
    d.prepare(`DELETE FROM settings WHERE key IN ('${PENDING_LOST}', 'import_applied') OR key LIKE '${UNSHOWN}%' OR key LIKE '${LINKS_MADE}%'`),
    // How guests reach the hosts, typed on the Settings page, which may name a host's own phone or email.
    d.prepare("DELETE FROM settings WHERE key = 'contact'"),
    // Replies close, so the shared-password form can't start saving new names and emails afterwards.
    d.prepare("INSERT INTO settings (key, value) VALUES ('rsvp_closed', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value"),
    d.prepare(`INSERT INTO settings (key, value) VALUES ('${DELETED}', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(randomToken(9)),
    newVersion(d),
  ]);

  await replaceSigningKey();
}

/**
 * A new signing key ends every sign-in at once on the copy of the site that handled this, and
 * within a minute on any other running copy. Anyone who signs straight back in stays signed in.
 */
export async function signEveryoneOut() {
  await replaceSigningKey();
}

/**
 * A day and time typed in the event's time zone, such as 2027-04-02T18:00 from a date and time box, as the
 * database writes times (UTC, "2027-04-02 23:00:00"). Null when it isn't a day and time.
 */
export function utcFromLocal(local: string, timeZone: string = site.timeZone): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(local.trim());
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0));
  if (Number.isNaN(wall)) return null;
  return new Date(wallToUtc(wall, timeZone)).toISOString().slice(0, 19).replace('T', ' ');
}

/** Shared-password replies sent from `since` on, oldest first, for removing a flood of made-up replies in one go. */
export async function openRepliesSince(since: string) {
  const { results } = await db().prepare('SELECT id, name, created_at FROM open_replies WHERE created_at >= ? ORDER BY created_at, rowid')
    .bind(since).all<{ id: string; name: string; created_at: string }>();
  return results;
}
/**
 * Removes the replies the host was shown, by their ids. Times are kept to the second, so a reply sent in the
 * same second as the last one shown would match a time limit, and it stays this way. The removed replies'
 * places go back to the counts across everyone, so a flood of junk doesn't keep real guests from replying.
 */
export async function removeOpenReplies(since: string, ids: string[]): Promise<number> {
  const d = db();
  const parts: D1PreparedStatement[] = [];
  // D1 takes at most 100 values per statement.
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    parts.push(d.prepare(`DELETE FROM open_replies WHERE created_at >= ? AND id IN (${part.map(() => '?').join(', ')}) RETURNING created_at`).bind(since, ...part));
  }
  const sentAt: string[] = [];
  for (let i = 0; i < parts.length; i += BATCH_LIMIT) {
    for (const r of await d.batch(parts.slice(i, i + BATCH_LIMIT))) sentAt.push(...(r.results as { created_at: string }[]).map((x) => x.created_at));
  }
  await giveBackOpenReplies(sentAt);
  return sentAt.length;
}

/**
 * The older shared-password replies that count again once these are removed: a guest's newest reply replaced
 * their earlier one, so removing the newest brings the earlier answer back. The host is shown which first.
 */
export function revivedBy(open: OpenReply[], removing: Set<string>): OpenReply[] {
  const after = markLatest(open.filter((o) => !removing.has(o.id)));
  return open.filter((o) => !o.latest && !removing.has(o.id) && after.find((x) => x.id === o.id)?.latest);
}

export interface OpenReply {
  id: string; name: string; email: string | null; phone: string | null; attending: number; adults: number; children: number;
  access_note: string | null; note: string | null; created_at: string; latest: number;
  /** A fingerprint of the sign-in the reply came from, so a guest who sends the form again from it is counted once. */
  sign_in?: string | null;
  /** The event the reply was sent for. Empty for a reply saved before that was kept. */
  event?: string | null;
  /** The newer reply with the same email or phone that counts instead of this one. */
  replacedBy: OpenReplyRow | null;
  /**
   * A newer reply with the same email, phone or browser that counts on its own because it gives another
   * name, or another email, such as a parent replying for a grown child. The host checks it isn't one guest twice.
   */
  sharesWith: { reply: OpenReplyRow; by: 'email' | 'phone' | 'browser' } | null;
  /**
   * The invited household with the same email or phone, when there is one. Someone who forgot their personal
   * link may reply with the shared password too, and would then be counted twice.
   */
  onList: string | null;
  /**
   * A household the host removed or marked uninvited with the same email or phone, when none on the guest
   * list has it. The shared password still lets them reply, so the host decides whether this one counts.
   */
  offList: string | null;
}
/** A shared-password reply as it is saved, before the Replies page works out which ones count. */
type OpenReplyRow = Omit<OpenReply, 'latest' | 'replacedBy' | 'sharesWith' | 'onList' | 'offList'>;
/**
 * `yesPlaces` counts the yes answers from families listed by size that give one number for the whole family,
 * so the site can't say which of them are adults or children. A family whose places include both adults and
 * children is asked for each, so its yes places count in `yesAdults` and `yesKids`.
 */
export interface EventCount { slug: string; invited: number; yesAdults: number; yesKids: number; yesPlaces: number; no: number; waiting: number }

/**
 * Who in the household last answered, for the admin pages: the first name, or the full name when someone else
 * in the household has the same first name. A reply saved without the answerer's id shows the first name it kept.
 * Children invited without a parent are answered for by a parent who isn't on the list, so a child is never
 * named as the one who replied, as the guest page promises, and the name is left blank.
 */
export function answererName(h: Pick<Household, 'changed_by' | 'changed_by_id'>, people: Person[]): string {
  const p = h.changed_by_id ? people.find((x) => x.id === h.changed_by_id) : undefined;
  if (p?.is_child) return '';
  if (!p) {
    const named = people.filter((x) => !x.plus_one_of && h.changed_by && normName(x.first) === normName(h.changed_by));
    return named.length && named.every((x) => x.is_child) ? '' : h.changed_by ?? '';
  }
  const twin = people.some((x) => x.id !== p.id && !x.plus_one_of && x.household_id === p.household_id && normName(x.first) === normName(p.first));
  return twin ? fullName(p) : p.first;
}

export async function summary() {
  const d = db();
  const [p, i, r, h, o, x] = await d.batch([
    d.prepare("SELECT p.* FROM people p JOIN households h ON h.id = p.household_id WHERE p.status = 'invited' AND h.status = 'invited'"),
    d.prepare('SELECT person_id, event FROM invitations'),
    d.prepare('SELECT person_id, event, attending FROM replies'),
    d.prepare("SELECT * FROM households WHERE status = 'invited' ORDER BY name"),
    // Every reply is kept. Which one counts is worked out below, so the rule can match names as well as contacts.
    d.prepare('SELECT * FROM open_replies ORDER BY created_at DESC, rowid DESC'),
    d.prepare("SELECT name, email, phone FROM households WHERE status != 'invited' ORDER BY name"),
  ]);
  const people = p.results as Person[];
  const households = h.results as Household[];
  const onList = contactMatcher(households);
  const offList = contactMatcher(x.results as Contact[]);
  const open: OpenReply[] = markLatest(o.results as OpenReplyRow[]).map((r) => {
    const listed = onList(r)?.name ?? null;
    return { ...r, onList: listed, offList: listed ? null : offList(r)?.name ?? null };
  });

  const invited = new Set((i.results as { person_id: string; event: string }[]).map((x) => `${x.person_id}:${x.event}`));
  const reply = new Map((r.results as { person_id: string; event: string; attending: number }[]).map((x) => [`${x.person_id}:${x.event}`, x.attending]));
  // A guest someone brings is asked about only for the events that person said yes to, so they count
  // nowhere else, even where a "no" was saved for them.
  const isInvited = (person: Person, slug: string) => person.plus_one_of
    ? invited.has(`${person.plus_one_of}:${slug}`) && reply.get(`${person.plus_one_of}:${slug}`) === 1
    : invited.has(`${person.id}:${slug}`);
  const counted = new Set(households.filter((x) => x.headcount).map((x) => x.id));
  // A family listed by size is asked for adults and children apart when its places for an event hold both,
  // the same rule the RSVP form follows, so those answers say who is an adult and who is a child.
  const kinds = new Map<string, Set<number>>();
  for (const x of people) {
    if (x.plus_one_of || !counted.has(x.household_id)) continue;
    for (const slug of SLUGS) {
      if (!invited.has(`${x.id}:${slug}`)) continue;
      const k = `${x.household_id}:${slug}`;
      kinds.set(k, (kinds.get(k) ?? new Set<number>()).add(x.is_child ? 1 : 0));
    }
  }
  /** Whether a yes from this person says if they are an adult or a child. */
  const ageKnown = (person: Person, slug: string) => !counted.has(person.household_id) || (kinds.get(`${person.household_id}:${slug}`)?.size ?? 0) > 1;
  const counts: EventCount[] = SLUGS.map((slug) => {
    const list = people.filter((person) => isInvited(person, slug));
    const ans = (person: Person) => reply.get(`${person.id}:${slug}`);
    return {
      slug,
      invited: list.length,
      yesAdults: list.filter((x) => ans(x) === 1 && !x.is_child && ageKnown(x, slug)).length,
      yesKids: list.filter((x) => ans(x) === 1 && x.is_child && ageKnown(x, slug)).length,
      yesPlaces: list.filter((x) => ans(x) === 1 && !ageKnown(x, slug)).length,
      no: list.filter((x) => ans(x) === 0).length,
      waiting: list.filter((x) => ans(x) === undefined && !x.plus_one_of).length,
    };
  });
  // A reply sent for an event that no longer takes shared-password replies isn't counted for the one that does now.
  const forOpen = (x: { event?: string | null }) => !x.event || x.event === openRsvpEvent?.slug;
  const current = open.filter((x) => x.latest && forOpen(x));
  const elsewhere = [...new Set(open.filter((x) => x.latest && !forOpen(x)).map((x) => x.event!))]
    .map((slug) => ({ slug, title: site.events.find((e) => e.slug === slug)?.title ?? slug, replies: open.filter((x) => x.latest && x.event === slug).length }));
  const openYes = current.filter((x) => x.attending);
  const openCount = { replies: current.length, yesAdults: openYes.reduce((n, x) => n + x.adults, 0), yesKids: openYes.reduce((n, x) => n + x.children, 0), no: current.filter((x) => !x.attending).length };
  return { people, replies: reply, households, open, counts, openCount, openSlug: openRsvpEvent?.slug, openElsewhere: elsewhere, forOpen, isInvited, ageKnown };
}

export type ReplyStatus = 'Coming' | 'Partly' | 'Not coming' | 'No reply' | 'Needs to finish';

/**
 * Where each household's reply stands. It is Partly when some answers are yes and some are no, across its
 * people and events. It is Needs to finish when it replied but its form still has a question open, the same
 * test its own page uses to ask it to finish: someone added or invited to another event since, numbers a
 * guest list change cleared, or a note it's asked to give again. People are grouped by household first, so a
 * long guest list stays quick to show.
 */
export function householdStatuses(s: Pick<Awaited<ReturnType<typeof summary>>, 'people' | 'households' | 'replies' | 'isInvited'>): Map<string, ReplyStatus> {
  const answers = new Map<string, number[]>();
  const open = new Set<string>();
  for (const p of s.people) {
    if (p.plus_one_of) continue;
    const list = answers.get(p.household_id) ?? [];
    for (const e of SLUGS) {
      if (!s.isInvited(p, e)) continue;
      const a = s.replies.get(`${p.id}:${e}`);
      if (a !== undefined) list.push(a);
      else open.add(p.household_id);
    }
    answers.set(p.household_id, list);
  }
  return new Map(s.households.map((h) => {
    const a = answers.get(h.id) ?? [];
    const status: ReplyStatus = !a.length ? 'No reply' : open.has(h.id) || h.needs_reconfirm ? 'Needs to finish'
      : a.every((x) => x === 0) ? 'Not coming' : a.every((x) => x === 1) ? 'Coming' : 'Partly';
    return [h.id, status];
  }));
}

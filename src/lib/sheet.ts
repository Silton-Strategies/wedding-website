/**
 * The guest list sheet without the database: reading the CSV, writing a safe CSV, naming a
 * household and working out which person each row is. Nothing here imports Cloudflare or the
 * event config, so `node --test test/` can run it directly.
 */

/** One row of the sheet. `row` is the row number the host sees in the spreadsheet, header included. */
export interface SheetRow { row: number; cells: Record<string, string> }

const columnKey = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/**
 * Reads CSV as exported from Google Sheets, Excel or Numbers: quoted fields, commas and line breaks
 * inside quotes, a byte order mark, and the semicolon lists that Excel writes in many countries.
 */
export function readSheet(text: string): { columns: string[]; rows: SheetRow[] } {
  const s = text.replace(/^﻿/, '');
  // Excel saves with semicolons where a comma is the decimal mark. A header with no commas tells us which it is.
  const headerLine = s.split(/\r\n|\n|\r/).find((l) => l.trim()) ?? '';
  const sep = !headerLine.includes(',') && headerLine.includes(';') ? ';' : ',';
  const records: string[][] = [];
  let row: string[] = [], cell = '', quoted = false, fresh = true;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && fresh) { quoted = true; fresh = false; }
    else if (c === sep) { row.push(cell); cell = ''; fresh = true; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); records.push(row); row = []; cell = ''; fresh = true;
    } else { cell += c; fresh = false; }
  }
  if (cell || row.length) { row.push(cell); records.push(row); }

  const headAt = records.findIndex((r) => r.some((x) => x.trim()));
  if (headAt < 0) return { columns: [], rows: [] };
  // A blank header cell is a column the host never named, so its cells are left out rather than reported.
  const keys = records[headAt].map(columnKey);
  const rows: SheetRow[] = [];
  for (let i = headAt + 1; i < records.length; i++) {
    const r = records[i];
    if (!r.some((x) => x.trim())) continue;
    const cells: Record<string, string> = {};
    keys.forEach((k, j) => { if (k && !(k in cells)) cells[k] = (r[j] ?? '').trim(); });
    // Each record is one spreadsheet row, even when a quoted cell holds a line break, so this matches what the host sees.
    rows.push({ row: i + 1, cells });
  }
  return { columns: [...new Set(keys.filter(Boolean))], rows };
}

/** The sheet as plain records, one per non-blank row. */
export function parseCsv(text: string): Record<string, string>[] {
  return readSheet(text).rows.map((r) => r.cells);
}

/**
 * Spreadsheet-safe CSV. A cell that starts like a formula (=, +, -, @, a tab, or the same after
 * spaces) is kept as plain text, so a guest's note can never run as a formula in Excel or Sheets.
 */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (typeof v === 'string' && /^[\s ]*[=+\-@\t\r＝＋－＠]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** A Y in an event column, as people type it. */
export const yes = (v: string | undefined) => /^(y|yes|1|true|x)$/i.test((v ?? '').trim());

/**
 * A name for a household when the sheet leaves household_name empty: one person by full name,
 * two by first names, and three or more (or a family listed only by size) as "The ___ family".
 */
export function householdName(members: { first?: string; last?: string }[], family: boolean): string {
  const people = members.filter((m) => m.first);
  // A family row has no first name but may still carry the last name, so look past the named people for it.
  const last = people.find((m) => m.last)?.last ?? members.find((m) => m.last)?.last ?? '';
  const full = (m: { first?: string; last?: string }) => [m.first, m.last].filter(Boolean).join(' ');
  if (!family && people.length === 1) return full(people[0]);
  if (!family && people.length === 2) {
    return last && people[0].last === people[1].last ? `${people[0].first} and ${people[1].first} ${last}` : `${full(people[0])} and ${full(people[1])}`;
  }
  return `The ${last || people[0]?.first || 'Guest'} family`;
}

/** Names and contacts as people type them differently from one visit to the next. */
export const normName = (v: string | null | undefined) => (v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
export const normEmail = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();
export const normPhone = (v: string | null | undefined) => (v ?? '').replace(/\D/g, '');

/**
 * Marks which shared-password replies count, given the rows newest first. A newer reply replaces an
 * older one only when both the name and the email or phone match, so typing someone else's email
 * can't quietly replace that person's answer.
 */
export function markLatest<T extends { name: string; email: string | null; phone: string | null }>(newestFirst: T[]): (T & { latest: number })[] {
  const seen = new Set<string>();
  return newestFirst.map((o) => {
    const name = normName(o.name);
    const keys = [normEmail(o.email) && `e:${normEmail(o.email)}`, normPhone(o.phone) && `p:${normPhone(o.phone)}`]
      .filter(Boolean).map((k) => `${k}|${name}`);
    const latest = keys.every((k) => !seen.has(k)) ? 1 : 0;
    keys.forEach((k) => seen.add(k));
    return { ...o, latest };
  });
}

export interface ExistingPerson { id: string; household_id: string; first: string; last: string; plus_one_of: string | null; status: string }
export interface PlannedPerson {
  id: string; row: number; first: string; last: string; isChild: boolean; plusOnes: number;
  status: 'invited' | 'uninvited'; cells: Record<string, string>;
}
export interface PlannedHousehold {
  id: string; name: string; email: string; phone: string; group: string;
  status: 'invited' | 'uninvited'; headcount: number | null; people: PlannedPerson[];
  /** People already in this household who aren't anywhere in the sheet now. */
  dropped: ExistingPerson[];
}

const uninvited = (v: string | undefined) => /^uninvited$/i.test((v ?? '').trim());
const MAX_PLACES = 20;

/**
 * Works out who each row is. A person_id in the sheet wins. A row without one keeps the id of the
 * person with the same first and last name already in that household, so sorting the sheet never
 * hands one guest's answers to another. Only someone new gets a fresh number.
 */
export function planImport(rows: SheetRow[], existing: ExistingPerson[]): { households: PlannedHousehold[]; problems: string[] } {
  const problems: string[] = [];
  const taken = new Set(existing.map((p) => p.id));
  const claimed = new Map<string, number>();
  type Draft = Omit<PlannedPerson, 'id'> & { id: string | null };
  const drafts = new Map<string, { rows: SheetRow[]; people: Draft[]; family: number | null }>();

  for (const r of rows) {
    const c = r.cells;
    const hid = c.household_id ?? '';
    const size = Math.floor(Number(c.family_size) || 0);
    if (!hid || (!c.first && size <= 0)) {
      problems.push(`Row ${r.row} needs a household_id and a first name (or a family_size), so it was skipped.`);
      continue;
    }
    const h = drafts.get(hid) ?? { rows: [], people: [], family: null };
    const status = uninvited(c.status) ? 'uninvited' : 'invited';
    if (!c.first) {
      // One row for a family listed without names: it becomes numbered places that answer with a count.
      const places = Math.min(size, MAX_PLACES);
      const ids = Array.from({ length: places }, (_, n) => `${hid}-${n + 1}`);
      const clash = ids.find((id) => claimed.has(id));
      if (clash) {
        problems.push(`Row ${r.row} lists a family whose numbered places are already used by row ${claimed.get(clash)}, so row ${r.row} was skipped.`);
        continue;
      }
      const kids = c.children === undefined || c.children === '' ? null : Math.max(0, Math.min(places, Math.floor(Number(c.children) || 0)));
      ids.forEach((id, n) => {
        claimed.set(id, r.row);
        // The last places are the children, so a family that says "2 of 4 coming" counts the adults first.
        const isChild = kids === null ? /child|kid/i.test(c.adult_or_child ?? '') : n >= places - kids;
        h.people.push({ id, row: r.row, first: `Guest ${n + 1}`, last: c.last ?? '', isChild, plusOnes: 0, status, cells: c });
      });
      h.family = size;
    } else {
      const id = c.person_id || null;
      if (id && claimed.has(id)) {
        problems.push(`Rows ${claimed.get(id)} and ${r.row} both use the person_id ${id}, so row ${r.row} was skipped. Each person needs their own person_id.`);
        continue;
      }
      if (id) claimed.set(id, r.row);
      h.people.push({
        id, row: r.row, first: c.first, last: c.last ?? '', isChild: /child|kid/i.test(c.adult_or_child ?? ''),
        plusOnes: Math.max(0, Math.min(3, Math.floor(Number(c.plus_ones_allowed) || 0))), status, cells: c,
      });
    }
    h.rows.push(r);
    drafts.set(hid, h);
  }

  // Blank ids are filled only after every typed id is known, so a new number never takes one that a later row uses.
  const households: PlannedHousehold[] = [];
  for (const [hid, h] of drafts) {
    const mine = existing.filter((p) => p.household_id === hid && !p.plus_one_of);
    for (const p of h.people) {
      if (p.id) continue;
      const match = mine.find((e) => !claimed.has(e.id) && normName(e.first) === normName(p.first) && normName(e.last) === normName(p.last));
      let id = match?.id;
      for (let n = 1; !id; n++) if (!taken.has(`${hid}-${n}`) && !claimed.has(`${hid}-${n}`)) id = `${hid}-${n}`;
      claimed.set(id, p.row);
      p.id = id;
    }
    const cells = h.rows.map((r) => r.cells);
    const people = h.people as PlannedPerson[];
    households.push({
      id: hid,
      name: cells.find((m) => m.household_name)?.household_name || householdName(cells, Boolean(h.family)),
      email: cells.find((m) => m.email)?.email ?? '',
      phone: cells.find((m) => m.phone)?.phone ?? '',
      group: cells.find((m) => m.group)?.group || cells.find((m) => m.side)?.side || '',
      status: people.every((p) => p.status === 'uninvited') ? 'uninvited' : 'invited',
      headcount: h.family,
      people,
      dropped: [],
    });
  }
  for (const h of households) h.dropped = existing.filter((p) => p.household_id === h.id && !p.plus_one_of && !claimed.has(p.id));
  return { households, problems };
}

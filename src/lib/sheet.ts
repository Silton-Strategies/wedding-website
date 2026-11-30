/**
 * The guest list sheet without the database: reading the CSV, writing a safe CSV, naming a
 * household and working out which person each row is. Nothing here imports Cloudflare or the
 * event config, so `node --test test/` can run it directly.
 */

/** One row of the sheet. `row` is the row number the host sees in the spreadsheet, header included. */
export interface SheetRow { row: number; cells: Record<string, string> }

const columnKey = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

// A cell pasted from a web page or a chat can carry characters nobody sees. In an id, "Z1-1" with a zero-width
// space reads as another person, though the preview shows the two the same. Ids, emails, phones and Y or N
// cells lose every invisible formatting character. Names keep the joiners and direction marks some scripts
// need, like the zero-width non-joiner in Persian names, and lose only the ones that never belong in a name.
const NAME_COLUMNS = new Set(['first', 'last', 'household_name', 'group', 'side', 'nicknames', 'notes']);
const invisibleInName = /[\u00ad\u200b\u2060\ufeff]/g;
const invisible = /[\p{Cf}\u034f\u115f\u1160\u3164\uffa0]/gu;
const visibleCell = (k: string, v: string) => v.replace(NAME_COLUMNS.has(k) ? invisibleInName : invisible, '');
// A name with a line break or a run of spaces in it, as a quoted cell can hold, would greet the household over
// two lines in a mail merge and in the links file. These cells are names and greetings, so each is one line.
const ONE_LINE = new Set(['first', 'last', 'household_name', 'group', 'side']);

/**
 * Reads CSV as exported from Google Sheets, Excel or Numbers: quoted fields, commas and line breaks
 * inside quotes, a byte order mark, the semicolon lists that Excel writes in many countries, and
 * the tab-separated cells a spreadsheet gives when its rows are copied and pasted.
 */
export function readSheet(text: string): { columns: string[]; rows: SheetRow[]; repeated: string[]; headerBelow?: { titleRow: number; headerRow: number } } {
  // One export can write "José" with é as one character and the next as e plus an accent. They look the same,
  // so they are made the same, or a re-import would read the person as someone new.
  const s = text.replace(/^﻿/, '').normalize('NFC');
  // Excel saves with semicolons where a comma is the decimal mark, and a paste from a spreadsheet uses tabs.
  // A header with no commas tells us which it is.
  const headerLine = s.split(/\r\n|\n|\r/).find((l) => l.trim()) ?? '';
  const sep = headerLine.includes(',') ? ',' : headerLine.includes('\t') ? '\t' : headerLine.includes(';') ? ';' : ',';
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
  if (headAt < 0) return { columns: [], rows: [], repeated: [] };
  // A blank header cell is a column the host never named, so its cells are left out rather than reported.
  const keys = records[headAt].map(columnKey);
  // A title like "Our guest list" above the header, or the sep=, line Excel can add, would be read as the header,
  // and the real header row as a guest. The host is told which row is the header instead.
  if (!keys.includes('household_id')) {
    const below = records.slice(headAt + 1, headAt + 11).findIndex((r) => r.some((x) => columnKey(x) === 'household_id'));
    if (below >= 0) return { columns: [], rows: [], repeated: [], headerBelow: { titleRow: headAt + 1, headerRow: headAt + below + 2 } };
  }
  // Two headers that read the same, like "party" and "Party", keep only the first column's cells.
  const repeated = [...new Set(keys.filter((k, j) => k && keys.indexOf(k) !== j))];
  const rows: SheetRow[] = [];
  for (let i = headAt + 1; i < records.length; i++) {
    const r = records[i];
    if (!r.some((x) => x.trim())) continue;
    const cells: Record<string, string> = {};
    // The mark toCsv puts before a cell that starts like a formula comes off, so a downloaded sheet imports as it was.
    // So does the one the guest list sheet puts before a phone number made only of digits (textPhone).
    keys.forEach((k, j) => {
      if (!k || k in cells) return;
      const v = visibleCell(k, r[j] ?? '').trim().replace(k === 'phone' ? /^'(?=[\s\u00a0]*[\d=+\-@＝＋－＠])/ : /^'(?=[\s\u00a0]*[=+\-@＝＋－＠])/, '');
      cells[k] = ONE_LINE.has(k) ? v.replace(/\s+/g, ' ').trim() : v;
    });
    // Each record is one spreadsheet row, even when a quoted cell holds a line break, so this matches what the host sees.
    rows.push({ row: i + 1, cells });
  }
  return { columns: [...new Set(keys.filter(Boolean))], rows, repeated };
}

/** The sheet as plain records, one per non-blank row. */
export function parseCsv(text: string): Record<string, string>[] {
  return readSheet(text).rows.map((r) => r.cells);
}

/**
 * Spreadsheet-safe CSV. A cell that starts like a formula (=, +, -, @, a tab, or the same after
 * spaces) is kept as plain text, so a guest's note can never run as a formula in Excel or Sheets.
 * A phone number like +1 555-0100 gets the mark too, because Excel reads it as a sum and shows a
 * number or an error in its place. readSheet takes the mark off again when the file is imported.
 */
export function toCsv(rows: (string | number | null | undefined)[][], opts: { plainPhones?: number[] } = {}): string {
  const cell = (v: string | number | null | undefined, j: number) => {
    let s = v === null || v === undefined ? '' : String(v);
    // A file for a mail merge or a texting tool, like the personal links, keeps its phone numbers as typed,
    // because those tools would send the mark along. Digits, spaces and + ( ) . - can't make a formula do harm.
    const plain = opts.plainPhones?.includes(j) && /^[\d\s+().-]+$/.test(s);
    if (typeof v === 'string' && !plain && /^[\s ]*[=+\-@\t\r＝＋－＠]/.test(s)) s = `'${s}`;
    // Excel set to a language that writes 1,5 splits a CSV on semicolons, and some programs split on tabs, so a
    // note like "ok;=HYPERLINK(...)" is quoted too. Quoted, it stays one cell and the text after the ; can't start one.
    return /[",;\t\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/**
 * A phone number for the guest list sheet. Excel reads a number made only of digits as a number, so it
 * writes 447946010000 back as 4.47946E+11 and drops the 0 from 07946010000. The same mark toCsv uses keeps
 * it as text, and readSheet takes it off again.
 */
export const textPhone = (v: string | null | undefined) => {
  const s = (v ?? '').trim();
  return /^\d+$/.test(s) ? `'${s}` : s;
};

/** A phone number a spreadsheet wrote as a number in scientific notation, like 4.47946E+11, whose digits are lost. */
export const unreadablePhone = (v: string | null | undefined) => /^\d+(\.\d+)?E\+?\d+$/i.test((v ?? '').trim());
/**
 * Whether a phone number in the sheet is the saved one with only its spacing, plus sign or leading zeros gone,
 * as a spreadsheet leaves a number it read as a number. The saved one is kept then, since it says more.
 */
export const phoneLostFormat = (saved: string | null | undefined, typed: string | null | undefined) => {
  const t = (typed ?? '').trim();
  const s = (saved ?? '').trim();
  return /^\d+$/.test(t) && t !== s && !!normPhone(s) && normPhone(s).replace(/^0+/, '') === t.replace(/^0+/, '');
};

/**
 * Whether a saved name came back with a question mark where some of its letters were, as Excel writes it when
 * it saves "CSV (Comma delimited)": that keeps only Western European letters, so "דנה כהן" comes back as
 * "??? ???". Letters it can't keep may also come back plain, like ł as l, so only those places may differ.
 */
export function lettersLost(saved: string, typed: string): boolean {
  const a = [...saved.normalize('NFC')];
  const b = [...typed.normalize('NFC')];
  if (a.length !== b.length) return false;
  return a.every((c, i) => c === b[i] || /[^\x00-\x7f]/.test(c)) && a.some((c, i) => c !== b[i] && b[i] === '?');
}
/**
 * Whether a name in the sheet looks like one Excel's "CSV (Comma delimited)" emptied of its letters, with no
 * saved name to compare it to: two question marks in a row, or a word made only of question marks, like the
 * "?" a one-letter Chinese family name becomes.
 */
export const questionMarkName = (v: string | null | undefined) => /\?\?|(^|\s)[\p{P}\p{S}]*\?[\p{P}\p{S}]*(?=\s|$)/u.test(v ?? '');
/**
 * Whether a name has a question mark right before a letter, as "Małgorzata Łukasiewicz" or "Nguyễn Văn An" come
 * back from Excel's "CSV (Comma delimited)": "Ma?gorzata ?ukasiewicz", "Nguy?n V?n An". A question mark a host
 * types after a word, like "Guest?", is left alone.
 */
export const questionMarkLetter = (v: string | null | undefined) => /\?\p{L}/u.test(v ?? '');
/**
 * A name read in the wrong encoding: “JosÃ©” or “Oâ€™Brien” where a UTF-8 file was read as Western European
 * text, or “JosŽ” and “Mu–oz” where a Mac Roman file was, as Excel for Mac's Comma Separated Values saves one.
 * In the first, each accented letter becomes two or three characters. In the second, it becomes a capital or
 * a mark right after a small letter. Names written that way look right in the sheet, so the host can't see it there.
 */
const GARBLED = /[Â-ß][\u0080-¿€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]|[à-ï][\u0080-¿€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]{2}|\p{Ll}[\u0080-\u009FŽŠŒŸ‡ˆ‰•‹›˜™]|\p{Ll}[–—]\p{Ll}/u;
export const garbledName = (v: string | null | undefined) => GARBLED.test(v ?? '');
/** Whether a cell in an event column reads as a Y or an N, a blank being N. */
export const eventCellRead = (v: string | undefined) => yes(v) || no(v);
/** An email address as the reply form takes one: something, an @, and a domain with a dot in it. */
export const fullEmail = (v: string | null | undefined) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v ?? '').trim());

/** A Y in an event column, as people type it. */
export const yes = (v: string | undefined) => /^(y|yes|1|true|x)$/i.test((v ?? '').trim());
/** An N in an event column, as people type it. A blank cell means not invited too. */
const no = (v: string | undefined) => /^(n|no|0|false|)$/i.test((v ?? '').trim());

/**
 * A name for a household when the sheet leaves household_name empty: one person by full name, and two or more
 * by first names, with the last name once at the end when they all share it ("Sam, Lee and Ari Rivera") and
 * without it when they don't ("Jamie, Morgan and Sky"). Different last names are common in one family, so the
 * site never calls a home "families", and only names a family by its last name when that is all the host gave:
 * a family listed by size, as "The Okafor family". One with no names at all is "Household H003", which the
 * home page doesn't use as a greeting.
 */
export function householdName(members: { first?: string; last?: string }[], family: boolean, id = ''): string {
  const people = members.filter((m) => m.first);
  const full = (m: { first?: string; last?: string }) => [m.first, m.last].filter(Boolean).join(' ');
  const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
  if (!family && people.length === 1) return full(people[0]);
  if (!family && people.length === 2) {
    const last = people[0].last;
    return last && people[0].last === people[1].last ? `${people[0].first} and ${people[1].first} ${last}` : `${full(people[0])} and ${full(people[1])}`;
  }
  if (people.length) {
    const lasts = new Set(people.map((m) => (m.last ?? '').trim()));
    const shared = lasts.size === 1 ? [...lasts][0] : '';
    return `${list(people.map((m) => m.first!))}${shared ? ` ${shared}` : ''}`;
  }
  // A family row has no first name but may still carry the last name.
  const last = members.map((m) => (m.last ?? '').trim()).find(Boolean);
  return last ? `The ${last} family` : unnamedHousehold(id);
}

/**
 * The people a household's name is made from, in the order of their person_ids. The name follows the ids
 * rather than the rows, so sorting the sheet by first name doesn't turn "Gus and Di" into "Di and Gus".
 */
const byPersonId = new Intl.Collator('en', { numeric: true });
export const inNameOrder = <T extends { id?: string }>(people: T[]): T[] => [...people].sort((a, b) => byPersonId.compare(a.id ?? '', b.id ?? ''));

/**
 * Whether a saved household name is the one the site makes from these people, who should be the ones still
 * invited. A name the site made keeps following the people, and is never kept as if the host had typed it.
 * Any other name, like "The Rivera family" typed in household_name, is the host's and stays.
 */
export function madeName(name: string, members: { id?: string; first?: string; last?: string }[], family: boolean, id = ''): boolean {
  return name === householdName(family ? members : inNameOrder(members), family, id);
}

/** The name of a household the sheet gives no name at all. */
export const unnamedHousehold = (id: string) => (id ? `Household ${id}` : 'Your household');
/** Whether a name is the one unnamedHousehold made, which says nothing a guest would want to be greeted by. */
export const isUnnamedHousehold = (name: string) => /^Household \S+$|^Your household$/.test(name.trim());

/** Names and contacts as people type them differently from one visit to the next. */
export const normName = (v: string | null | undefined) => (v ?? '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
export const normEmail = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();
/**
 * Digits typed in another script, like the Arabic ٠٥٤ or the Persian ۰۹۱۲, as 0 to 9, so a phone number from
 * a phone set to Arabic or Persian keeps its digits. Unicode puts each script's ten digits in a row from 0 to 9,
 * so a digit's value is how far it is from the start of its row.
 */
const asciiDigits = (s: string) => s.replace(/(?![0-9])\p{Nd}/gu, (d) => {
  const at = d.codePointAt(0)!;
  let start = at;
  while (/\p{Nd}/u.test(String.fromCodePoint(start - 1))) start--;
  return String((at - start) % 10);
});
export const normPhone = (v: string | null | undefined) => asciiDigits(v ?? '').replace(/\D/g, '');
/**
 * A phone number's digits without the zeros in front, or '' when fewer than 7 are left. A leading 0 is how many
 * countries write a number at home (052 in Israel, 020 in London) and 00 starts an international call, so
 * without them "020 7946 0123" and "+44 20 7946 0123" end the same way. Fewer than 7 digits, like "12", can't be called.
 */
export const phoneDigits = (v: string | null | undefined) => {
  const digits = normPhone(v).replace(/^0+/, '');
  return digits.length >= 7 ? digits : '';
};
/** The words of a name, without the ones many households share, so "Pat Lee" and "Pat and Sam Lee" share pat and lee. */
const nameWords = (v: string | null | undefined) => new Set(normName(v).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !['and', 'the', 'family', 'household'].includes(w)));
export const shareAName = (a: string | null | undefined, b: string | null | undefined) => {
  const words = nameWords(a);
  return [...nameWords(b)].some((w) => words.has(w));
};
/**
 * Whether two phone numbers are one number written two ways, with or without a country code or the leading
 * 0. One must end with the digits of the other. When the shorter has 9 digits or more, that is a whole number
 * and enough on its own. A shorter one, like 555-0142 typed without its area code or an 8-digit number from
 * Singapore, can belong to two families in different places, so the names must share a word too.
 */
export function samePhone(a: { name: string; phone: string | null }, b: { name: string; phone: string | null }): boolean {
  const [x, y] = [phoneDigits(a.phone), phoneDigits(b.phone)].sort((m, n) => m.length - n.length);
  if (!x || !y.endsWith(x)) return false;
  return x.length >= 9 || shareAName(a.name, b.name);
}
/** Whether a phone number matches a later reply on its own, whatever name that reply gives (samePhone). */
export const phoneMatchesAlone = (v: string | null | undefined) => phoneDigits(v).length >= 9;
/** Numbers that might be one number share their last 7 digits, so only those few are compared. */
const phoneBucket = (v: string | null | undefined) => phoneDigits(v).slice(-7);

/** The words of a name as a guest might shorten them, keeping initials, so "J. Lee" and "K. Lee" stay two names. */
const guestWords = (v: string | null | undefined) => normName(v).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !['and', 'the', 'family', 'household'].includes(w));
/** Words that tell a parent and child of the same name apart, each written the one way it is compared. */
const SUFFIXES: Record<string, string> = { jr: 'jr', junior: 'jr', sr: 'sr', senior: 'sr', ii: 'ii', iii: 'iii', iv: 'iv' };
const suffixOf = (words: string[]) => words.map((w) => SUFFIXES[w]).filter(Boolean).sort().join(' ');
/**
 * Whether two names on shared-password replies can be one guest's. Each word of the name with fewer words
 * must match a word of the other, or be the start of it, so "Pat Lee" fits "Pat and Sam Lee" and "Patricia
 * Lee", and "J Lee" fits "Jo Lee". That also lets "Dan Okafor" fit "Dana Okafor", because nothing in the
 * letters tells Dana from Daniel, and a guest who changes their reply often writes their name another way.
 * The older reply is kept and marked with the newer one's name, so the host can spot two people counted
 * as one. A Jr., Sr., II, III or IV must be on both names or neither, so "Sam Lee" and "Sam Lee Jr." are a
 * parent and child. "Pat Lee" and "Sam Lee" share a surname but are two people, often a family replying
 * from one phone or one browser, and the page tells them both replies count.
 */
export function oneGuestsName(a: string | null | undefined, b: string | null | undefined): boolean {
  const [short, long] = [guestWords(a), guestWords(b)].map((ws) => ws.map((w) => SUFFIXES[w] ?? w)).sort((x, y) => x.length - y.length);
  if (!short.length) return normName(a) === normName(b);
  if (suffixOf(short) !== suffixOf(long)) return false;
  return short.every((w) => long.some((l) => l.startsWith(w) || w.startsWith(l)));
}

/**
 * Marks which shared-password replies count, given the rows newest first. Guests are told to send the
 * form again to change their reply, so a newer reply counts in place of an older one when it is the same
 * guest's: the same email, the same phone (samePhone), or the same sign-in, under a name that fits the
 * older one's (oneGuestsName). A sign-in is one browser, so that catches a guest who replies again with a
 * number too short to match. Two different emails are two people, except from one sign-in under exactly the
 * same name, which is a guest changing their email with "Change this reply". Anyone else replying from the
 * same phone or browser under their own name, as the page invites them to, is counted on their own, and
 * `sharesWith` names the newer reply they share a contact with, so the host can check it isn't one guest
 * counted twice. Anyone with the password could type someone else's email, so the older reply is kept and
 * `replacedBy` names the newer one, which lets the host spot a reply that replaced someone else's.
 */
export function markLatest<T extends { name: string; email: string | null; phone: string | null; sign_in?: string | null }>(newestFirst: T[]): (T & { latest: number; replacedBy: T | null; sharesWith: { reply: T; by: 'email' | 'phone' | 'browser' } | null })[] {
  type Seen = { row: T; head: T };
  // Each reply seen so far, by email, sign-in and phone, with the newest reply its chain counts as.
  const byEmail = new Map<string, Seen[]>();
  const bySignIn = new Map<string, Seen[]>();
  const byPhone = new Map<string, Seen[]>();
  const add = (map: Map<string, Seen[]>, k: string, x: Seen) => map.set(k, [...(map.get(k) ?? []), x]);
  return newestFirst.map((o) => {
    const email = normEmail(o.email);
    const bucket = phoneBucket(o.phone);
    const otherEmail = (x: T) => !!email && !!normEmail(x.email) && normEmail(x.email) !== email;
    const sameEmail = email ? byEmail.get(email) ?? [] : [];
    const samePhones = bucket ? (byPhone.get(bucket) ?? []).filter((x) => samePhone(x.row, o)) : [];
    const sameSignIn = o.sign_in ? bySignIn.get(o.sign_in) ?? [] : [];
    const newer = sameEmail.find((x) => oneGuestsName(x.row.name, o.name))?.head
      ?? samePhones.find((x) => !otherEmail(x.row) && oneGuestsName(x.row.name, o.name))?.head
      ?? sameSignIn.find((x) => (otherEmail(x.row) ? normName(x.row.name) === normName(o.name) : oneGuestsName(x.row.name, o.name)))?.head
      ?? null;
    const head = newer ?? o;
    const shared: { reply: T; by: 'email' | 'phone' | 'browser' } | undefined = newer ? undefined
      : sameEmail[0] ? { reply: sameEmail[0].row, by: 'email' }
        : samePhones[0] ? { reply: samePhones[0].row, by: 'phone' }
          : sameSignIn[0] ? { reply: sameSignIn[0].row, by: 'browser' } : undefined;
    const seen = { row: o, head };
    if (email) add(byEmail, email, seen);
    if (bucket) add(byPhone, bucket, seen);
    if (o.sign_in) add(bySignIn, o.sign_in, seen);
    return { ...o, latest: newer ? 0 : 1, replacedBy: newer, sharesWith: shared ?? null };
  });
}

export interface ExistingPerson { id: string; household_id: string; first: string; last: string; plus_one_of: string | null; status: string; is_child?: number }
export interface PlannedPerson {
  /** `isChild` and `plusOnes` are null when the sheet has no column for them, so what's saved stays as it is. */
  id: string; row: number; first: string; last: string; isChild: boolean | null; plusOnes: number | null;
  status: 'invited' | 'uninvited'; cells: Record<string, string>;
}
export interface PlannedHousehold {
  /** `email`, `phone` and `group` are null when the sheet has no column for them, so what's saved stays as it is. */
  id: string; name: string; email: string | null; phone: string | null; group: string | null;
  status: 'invited' | 'uninvited'; headcount: number | null; people: PlannedPerson[];
  /** People already in this household who aren't anywhere in the sheet now. */
  dropped: ExistingPerson[];
}

const uninvited = (v: string | undefined) => /^uninvited$/i.test((v ?? '').trim());
const knownStatus = (v: string | undefined) => /^(invited|uninvited)?$/i.test((v ?? '').trim());
const MAX_PLACES = 20;
/** The site names a guest someone brings `<person_id>-g1`, `-g2` and so on, so a listed person can't have such an id. */
export const looksLikeGuestId = (id: string) => /-g\d+$/i.test(id);

export interface ImportPlan {
  households: PlannedHousehold[];
  /** Rows that were skipped, and other things worth knowing. The rest of the sheet still imports. */
  problems: string[];
  /** Anything here stops the whole import, because going ahead could hand one guest's answers to someone else. */
  blockers: string[];
  /** People whose person_id moves them to another household. Their old answers are cleared. */
  moves: { id: string; name: string; from: string; to: string }[];
  /** People whose person_id stays but whose name changed. They keep their answers. */
  renames: { id: string; from: string; to: string }[];
  /** Households now listed by size whose named people become numbered places, like Guest 1. */
  toCounted: { id: string; names: string[] }[];
  /** Columns the sheet leaves out whose saved values are kept as they are. */
  absent: string[];
}

/**
 * Households whose id changed in the sheet while their people kept theirs, such as 001 turned into 1 by a
 * spreadsheet or H1 tidied into H001. A household counts as renamed when every person invited in it is
 * listed under one new household id with the same name as before, nobody from another household is listed
 * there, and its old id is gone from the sheet. A changed name too could be someone else given that id, so
 * that case is left to the checks for a person_id reused in another household. It keeps its link, reply and note, where moving each person would clear them all.
 */
export function householdRenames(rows: SheetRow[], existing: ExistingPerson[], names: Map<string, string> = new Map()): { from: string; to: string }[] {
  const sheetHids = new Set(rows.map((r) => r.cells.household_id ?? '').filter(Boolean));
  const usedHids = new Set(existing.map((p) => p.household_id));
  const where = new Map<string, Set<string>>();
  const named = new Map<string, string>();
  for (const r of rows) {
    const { household_id: hid, person_id: id, first } = r.cells;
    if (!hid || !id || !first) continue;
    named.set(id, `${normName(first)}\u0000${normName(r.cells.last)}`);
    const set = where.get(id) ?? new Set<string>();
    set.add(hid);
    where.set(id, set);
  }
  const homeOf = (id: string) => {
    const set = where.get(id);
    return set && set.size === 1 ? [...set][0] : null;
  };
  const byHousehold = new Map<string, ExistingPerson[]>();
  for (const p of existing) {
    if (p.plus_one_of) continue;
    byHousehold.set(p.household_id, [...(byHousehold.get(p.household_id) ?? []), p]);
  }
  const personById = new Map(existing.map((p) => [p.id, p]));
  // For each household id in the sheet, the saved households its listed people come from.
  const sources = new Map<string, Set<string>>();
  for (const [id, hids] of where) {
    const p = personById.get(id);
    if (!p) continue;
    for (const hid of hids) sources.set(hid, (sources.get(hid) ?? new Set<string>()).add(p.plus_one_of ? '' : p.household_id));
  }
  const found = new Map<string, string>();
  const targets = new Map<string, number>();
  for (const [from, people] of byHousehold) {
    if (sheetHids.has(from)) continue;
    const invited = people.filter((p) => p.status === 'invited');
    if (!invited.length) continue;
    const homes = new Set(invited.map((p) => homeOf(p.id)));
    if (homes.size !== 1) continue;
    const to = [...homes][0];
    if (!to || usedHids.has(to)) continue;
    if (invited.some((p) => named.get(p.id) !== `${normName(p.first)}\u0000${normName(p.last)}`)) continue;
    // Someone listed there who is already in another household makes it a mix of households, not one renamed.
    if ((sources.get(to)?.size ?? 0) !== 1) continue;
    found.set(from, to);
    targets.set(to, (targets.get(to) ?? 0) + 1);
  }
  // A family listed by size has no person_ids to follow. It counts as renamed when its new id is the saved one
  // with the zeros a spreadsheet takes off (003 into 3), and its last name, or its household_name, and its
  // number of places are the same, so the family keeps its link and its reply instead of being added twice.
  for (const r of rows) {
    const { household_id: to = '', first, last = '', household_name: name = '' } = r.cells;
    const size = Math.floor(Number(r.cells.family_size) || 0);
    if (!to || first || size <= 0 || usedHids.has(to)) continue;
    const from = [...byHousehold].filter(([hid, people]) => {
      if (hid === to || sheetHids.has(hid) || found.has(hid) || withoutZeros(hid) !== withoutZeros(to)) return false;
      const places = people.filter((p) => p.status === 'invited');
      const sameName = normName(last) ? normName(last) === normName(places[0]?.last) : !!normName(name) && normName(name) === normName(names.get(hid));
      return places.length === Math.min(size, MAX_PLACES) && places.every((p) => placeNumber(p) > 0) && sameName;
    });
    if (from.length !== 1) continue;
    found.set(from[0][0], to);
    targets.set(to, (targets.get(to) ?? 0) + 1);
  }
  return [...found].filter(([, to]) => targets.get(to) === 1).map(([from, to]) => ({ from, to }));
}

/** An id with the zeros taken off the front of each number in it, the way a spreadsheet turns 003 into 3. */
const withoutZeros = (id: string) => id.replace(/(^|\D)0+(?=\d)/g, '$1');
/**
 * An id a spreadsheet reads as a date: 9-1 or 9/1/2026, 2026-09-01, or what it writes in their place, like
 * 1-Sep or Sep-26. Names of months are matched only whole or as their usual short form, so Ann-1 isn't one.
 */
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)';
const DATE_ID = new RegExp(`^(\\d{1,2}[-/.]\\d{1,2}([-/.]\\d{2,4})?|\\d{4}[-/.]\\d{1,2}[-/.]\\d{1,2}|\\d{1,2}[- ]${MONTH}([- ]\\d{2,4})?|${MONTH}[- ]\\d{1,4})$`, 'i');
export const looksLikeDate = (id: string) => DATE_ID.test(id.trim());
/** The number of a family's numbered place, like 2 for Guest 2, or 0 for anyone listed by name. */
export const placeNumber = (p: { first: string }) => Number(/^Guest (\d+)$/.exec(p.first)?.[1] ?? 0);

/**
 * The most characters each of these cells keeps, the same as the reply form's boxes (MAX in rsvp.ts): a guest's
 * name for first and last, a household's name for household_name, and the form's email and phone. group and
 * side have no box, so they keep a household name's length. A cell longer than that is almost always a note or
 * a whole message pasted into the wrong column, and it would land in every greeting, download and links file.
 */
export const CELL_LIMITS = { first: 80, last: 80, household_name: 120, group: 120, side: 120, email: 200, phone: 40 } as const;
const ADDRESS = /[^\s@;,/<>()"“”]+@[^\s@;,/<>()"“”]+/g;
/** Every email address in a cell, so two typed into one, as a couple's often are, can be told apart. */
export const emailsIn = (v: string | null | undefined) => (v ?? '').match(ADDRESS) ?? [];
/**
 * Every phone number in a cell, split where a host writes two, at ; , / & or "or" or "and". Only a part with
 * enough digits to call counts, so "555/555-0100" or "555-0100, ext. 12" stays one number.
 */
export const phonesIn = (v: string | null | undefined) => (v ?? '').split(/[;,/&]|\s(?:or|and)\s/i).map((x) => x.trim()).filter((x) => phoneDigits(x));

/**
 * Cuts cells longer than CELL_LIMITS, and keeps only the first email or phone number of a cell that holds two.
 * Two numbers read as one would join their digits into one long number that matches neither, so a guest who
 * replies with the shared password from the first number is never matched to the household. Changes the rows
 * in place, before anything reads them, and returns a line for the preview naming each row it changed.
 */
export function tidyCells(rows: SheetRow[]): string[] {
  const lines: string[] = [];
  const two = { email: [] as { row: number; was: string; kept: string }[], phone: [] as { row: number; was: string; kept: string }[] };
  const long = new Map<keyof typeof CELL_LIMITS, number[]>();
  for (const r of rows) {
    const c = r.cells;
    const emails = emailsIn(c.email);
    if (emails.length > 1) {
      two.email.push({ row: r.row, was: c.email, kept: emails[0] });
      c.email = emails[0];
    }
    const phones = phonesIn(c.phone);
    if (phones.length > 1) {
      two.phone.push({ row: r.row, was: c.phone, kept: phones[0] });
      c.phone = phones[0];
    }
    for (const k of Object.keys(CELL_LIMITS) as (keyof typeof CELL_LIMITS)[]) {
      // Cut by whole characters, so an emoji or a letter outside the basic set is never split in half.
      const chars = [...(c[k] ?? '')];
      if (chars.length <= CELL_LIMITS[k]) continue;
      c[k] = chars.slice(0, CELL_LIMITS[k]).join('').trim();
      long.set(k, [...(long.get(k) ?? []), r.row]);
    }
  }
  for (const kind of ['email', 'phone'] as const) {
    const at = two[kind];
    if (!at.length) continue;
    const what = kind === 'email' ? 'email addresses' : 'phone numbers';
    lines.push(`${rowList(at.map((x) => x.row))} ${at.length === 1 ? 'has' : 'have'} two ${what} in the ${kind} cell, like “${at[0].was}”. The site keeps one email and one phone number for each household, so it keeps the first, “${at[0].kept}”, and leaves the other out. Keep the one the household’s link should go to in the ${kind} cell. To keep the other in your sheet, move it to the notes column, which the site leaves alone, then import again.`);
  }
  if (long.size) {
    const said = [...long].map(([k, at]) => `${rowList(at)} ${at.length === 1 ? 'has' : 'have'} a ${k} longer than the ${CELL_LIMITS[k]} characters the site keeps.`);
    lines.push(`${said.join(' ')} Only the start of each was kept. A cell that long is usually a note or a whole message pasted into the wrong column. Fix those cells in the sheet and import again.`);
  }
  return lines;
}

/**
 * Works out who each row is. A person_id in the sheet wins. A row without one keeps the id of the
 * person with the same first and last name already in that household, so sorting the sheet doesn't
 * hand one guest's answers to another. Two people with the same name in one household can only be
 * told apart by their person_ids, so leaving those blank stops the import. Only someone new gets a
 * fresh number.
 */
export function planImport(rows: SheetRow[], existing: ExistingPerson[], eventKeys: string[] = []): ImportPlan {
  const problems: string[] = [];
  const blockers: string[] = [];
  const moves: ImportPlan['moves'] = [];
  const renames: ImportPlan['renames'] = [];
  const toCounted: ImportPlan['toCounted'] = [];
  const oddStatus: { row: number; value: string }[] = [];
  // Cells the site reads one way though the host may have meant another, reported together after the rows.
  const odd: OddCell[] = [];
  const noteOdd = (kind: OddCell['kind'], row: number, column: string, value: string, read: string) => odd.push({ kind, row, column, value: value.trim(), read });
  // A trimmed copy of the sheet may leave out a column. Its blank cells would otherwise wipe what's saved.
  const has = (k: string) => rows.some((r) => k in r.cells);
  const familyRow = (r: SheetRow) => !r.cells.first && Math.floor(Number(r.cells.family_size) || 0) > 0;
  // children only means something for a family listed by size, so a sheet of named people needn't have it.
  const absent = ['email', 'phone', 'group', 'adult_or_child', 'plus_ones_allowed', 'children']
    .filter((k) => rows.length && !has(k) && !(k === 'group' && has('side')) && (k !== 'children' || rows.some(familyRow)));
  // A sheet in someone's own layout, with "First Name" or "Name" in place of first, would skip every row one by one.
  const needed = ['household_id', ...(has('family_size') ? [] : ['first'])].filter((k) => rows.length && !has(k));
  if (needed.length) blockers.push(`The sheet has no ${needed.join(' or ')} column, so no row says who a guest is. The header row needs household_id, first and last, or family_size for a family listed by size, spelled as in the sheet template. Fix the header row, or copy your guests into the template.`);
  const skipped: number[] = [];
  /**
   * Rows that name a guest but would be skipped. A Google Sheet with a family's household_id cell merged across
   * its rows downloads with the id on the first row only, and the rest of the family would quietly be left off.
   */
  const noHousehold: number[] = [];
  const noFirst: { row: number; id: string }[] = [];
  const known = new Map(existing.map((p) => [p.id, p]));
  const full = (first: string, last: string) => [first, last].filter(Boolean).join(' ');
  const taken = new Set(existing.map((p) => p.id));
  const claimed = new Map<string, number>();
  /** Who each typed person_id belongs to in this sheet, to tell a repeated row from two people sharing an id. */
  const claimedBy = new Map<string, { hid: string; first: string; last: string }>();
  // Grouped once, because a long guest list would otherwise be searched again for every household.
  const listedIn = new Map<string, ExistingPerson[]>();
  for (const p of existing) {
    if (p.plus_one_of) continue;
    const list = listedIn.get(p.household_id);
    if (list) list.push(p);
    else listedIn.set(p.household_id, [p]);
  }
  // Two exports joined into one sheet repeat the header row partway down, and a spreadsheet's total row sits
  // under the guests. Either would become a household with its own link and count toward every event's total.
  const repeatsHeader = (r: SheetRow) => Object.entries(r.cells).filter(([k, v]) => v && columnKey(v) === k).length >= 2;
  const totalRow = (r: SheetRow) => (/^(grand )?(sub)?totals?:?$|^(sum|count):?$/i.test((r.cells.household_id ?? '').trim()) && !r.cells.email && !r.cells.phone)
    || ['household_id', 'household_name', 'first', 'last'].some((k) => /:$/.test((r.cells[k] ?? '').trim()));
  const junk = new Set<number>();
  const headerAgain = rows.filter(repeatsHeader).map((r) => r.row);
  const totals = rows.filter((r) => !headerAgain.includes(r.row) && totalRow(r)).map((r) => r.row);
  for (const n of [...headerAgain, ...totals]) junk.add(n);
  if (headerAgain.length) blockers.push(`${rowList(headerAgain)} ${headerAgain.length === 1 ? 'repeats' : 'repeat'} the header row, as happens when two sheets are joined, so ${headerAgain.length === 1 ? 'it would become a household' : 'each would become a household'} named after the columns. Delete ${headerAgain.length === 1 ? 'that row' : 'those rows'}, check that the rows under ${headerAgain.length === 1 ? 'it' : 'them'} have their columns in the same order as the top, then import again.`);
  if (totals.length) blockers.push(`${rowList(totals)} ${totals.length === 1 ? 'looks' : 'look'} like a total or a label, not a guest, so ${totals.length === 1 ? 'it would become a household' : 'each would become a household'} with its own link, counted at every event it has a Y or a 1 for. Delete ${totals.length === 1 ? 'that row' : 'those rows'} from the sheet, then import again.`);
  const blankNames = new Map<string, number[]>();
  type Draft = Omit<PlannedPerson, 'id'> & { id: string | null };
  const drafts = new Map<string, { rows: SheetRow[]; people: Draft[]; family: number | null }>();
  // A family listed by size is one row. Any other row with its household_id, a second family row or a named
  // person, leaves the site unsure whether to count the household or name it, and either guess would show a
  // greeting, a number of places and a guest list sheet that disagree.
  const listedRows = new Map<string, number[]>();
  const familyAt = new Map<string, number>();
  for (const r of rows) {
    const hid = r.cells.household_id ?? '';
    if (junk.has(r.row) || !hid || (!r.cells.first && !familyRow(r))) continue;
    listedRows.set(hid, [...(listedRows.get(hid) ?? []), r.row]);
    if (familyRow(r) && !familyAt.has(hid)) familyAt.set(hid, r.row);
  }
  const mixed = new Set([...familyAt.keys()].filter((hid) => listedRows.get(hid)!.length > 1));
  for (const hid of mixed) {
    const others = listedRows.get(hid)!.filter((n) => n !== familyAt.get(hid));
    blockers.push(`Row ${familyAt.get(hid)} lists household ${hid} as a family by its family_size, and ${rowList(others).replace(/^R/, 'r')} ${others.length === 1 ? 'lists' : 'list'} household ${hid} too. A family listed by size is one row with no first name. Keep only that row, or list everyone in household ${hid} by name and leave family_size empty.`);
  }

  for (const r of rows) {
    if (junk.has(r.row)) continue;
    const c = r.cells;
    const hid = c.household_id ?? '';
    const size = Math.floor(Number(c.family_size) || 0);
    if (!hid || (!c.first && size <= 0)) {
      if (!hid && (c.first || c.person_id)) noHousehold.push(r.row);
      else if (hid && c.person_id) noFirst.push({ row: r.row, id: c.person_id });
      else skipped.push(r.row);
      continue;
    }
    if (mixed.has(hid)) continue;
    const h = drafts.get(hid) ?? { rows: [], people: [], family: null };
    // Only blank or invited counts as invited, so a status like "declined" or "removed" never adds someone by mistake.
    if (!knownStatus(c.status)) oddStatus.push({ row: r.row, value: c.status.trim() });
    const status = knownStatus(c.status) && !uninvited(c.status) ? 'invited' : 'uninvited';
    for (const k of eventKeys) if (k in c && !yes(c[k]) && !no(c[k])) noteOdd('event', r.row, k, c[k], 'not invited');
    const ageCell = c.adult_or_child ?? '';
    const ageKnown = /^(adults?|child(ren)?|kids?|)$/i.test(ageCell.trim());
    if (!c.first) {
      // One row for a family listed without names: it becomes numbered places that answer with a count.
      const places = Math.min(size, MAX_PLACES);
      // A family's places are numbered after its household_id. One whose id changed since keeps the numbers
      // its places have, so their answers stay with them.
      const prefixes = new Set((listedIn.get(hid) ?? []).filter((p) => placeNumber(p)).map((p) => p.id.replace(/-\d+$/, '')));
      const prefix = prefixes.size === 1 ? [...prefixes][0] : hid;
      const ids = Array.from({ length: places }, (_, n) => `${prefix}-${n + 1}`);
      const clash = ids.find((id) => claimed.has(id));
      if (clash) {
        // Skipping the family would take its places off the guest list, with their answers, for one id.
        blockers.push(`Row ${r.row} lists a family in household ${hid}, which numbers its places ${ids[0]} to ${ids[ids.length - 1]}. But row ${claimed.get(clash)} already uses ${clash} as a person_id. Give that row a person_id nobody has used, or give this family another household_id.`);
        continue;
      }
      // A numbered place can carry the id of someone who has since moved to another household. Taking it
      // over would bring that person and their answers into this family.
      const elsewhere = ids.map((id) => known.get(id)).find((p) => p && (p.household_id !== hid || p.plus_one_of));
      if (elsewhere) {
        blockers.push(`Row ${r.row} lists a family in household ${hid}, which numbers its places ${ids[0]} to ${ids[ids.length - 1]}. But ${elsewhere.id} is already ${full(elsewhere.first, elsewhere.last) || 'a guest someone is bringing'} in household ${elsewhere.household_id}. Give this family a household_id nobody has used, or list its people by name.`);
        continue;
      }
      const named = ids.map((id) => known.get(id)).filter((p): p is ExistingPerson => !!p && !/^Guest \d+$/.test(p.first));
      if (named.length) toCounted.push({ id: hid, names: named.map((p) => full(p.first, p.last)) });
      if (!/^\d+$/.test((c.family_size ?? '').trim())) noteOdd('size', r.row, 'family_size', c.family_size ?? '', plural(places, 'place', 'places'));
      if (size > MAX_PLACES) problems.push(`Row ${r.row} has a family_size of ${size}, but a family listed by size can have at most ${MAX_PLACES} places, so it gets ${MAX_PLACES}. List a bigger family by name, or as two households.`);
      const kids = c.children === undefined || c.children === '' ? null : Math.max(0, Math.min(places, Math.floor(Number(c.children) || 0)));
      // A family whose sheet gives no number of children keeps the places saved as children, so a trimmed sheet
      // or a cleared cell can't turn a child who said yes into an adult on the caterer's list.
      const saved = ids.map((id) => known.get(id)).map((p) => (p && p.household_id === hid && !p.plus_one_of ? p : undefined));
      const savedKids = saved.filter((p) => p?.is_child).length;
      const keepAges = kids === null && (absent.includes('children') || savedKids > 0);
      if (kids === null && !absent.includes('children') && savedKids) problems.push(`Row ${r.row} leaves children empty for household ${hid}, which has ${plural(savedKids, 'child', 'children')} saved, so ${savedKids === 1 ? 'that place stays a child' : 'those places stay children'}. If none of the family are children, put 0.`);
      if (kids !== null && !/^\d+$/.test(c.children)) noteOdd('children', r.row, 'children', c.children, plural(kids, 'child', 'children'));
      else if (kids !== null && Number(c.children) > places) noteOdd('children', r.row, 'children', c.children, `${kids}, the family’s size`);
      if (kids === null && !keepAges && !absent.includes('adult_or_child') && !ageKnown) noteOdd('age', r.row, 'adult_or_child', ageCell, /child|kid/i.test(ageCell) ? 'children' : 'adults');
      ids.forEach((id, n) => {
        claimed.set(id, r.row);
        // The last places are the children, so a family that says "2 of 4 coming" counts the adults first.
        // Kept ages stay as many children as before, in the last places, so a family grown with children left empty
        // reads the same from the guest list sheet, which says only how many are children.
        const isChild = kids !== null ? n >= places - kids : keepAges && savedKids ? n >= places - savedKids
          : (keepAges && saved[n]) || absent.includes('adult_or_child') ? null : /child|kid/i.test(c.adult_or_child ?? '');
        h.people.push({ id, row: r.row, first: `Guest ${n + 1}`, last: c.last ?? '', isChild, plusOnes: 0, status, cells: c });
      });
      h.family = places;
    } else {
      const id = c.person_id || null;
      if (id && looksLikeGuestId(id)) {
        blockers.push(`Row ${r.row} uses the person_id ${id}. Ids ending in -g and a number are kept for the guests people name in their replies, so give this row a person_id that ends another way.`);
        continue;
      }
      if (!id) {
        const nameKey = `${hid}\u0000${normName(c.first)}\u0000${normName(c.last)}`;
        blankNames.set(nameKey, [...(blankNames.get(nameKey) ?? []), r.row]);
      }
      if (id && claimed.has(id)) {
        const before = claimedBy.get(id);
        // A copied row with the same name is the same person listed twice. Two names under one id would hand
        // one person's answers to the other, whichever row came first.
        if (before && before.hid === hid && normName(before.first) === normName(c.first) && normName(before.last) === normName(c.last ?? '')) {
          problems.push(`Rows ${claimed.get(id)} and ${r.row} both list ${full(c.first, c.last ?? '')} with the person_id ${id}, so row ${r.row} was skipped as a copy.`);
        } else {
          const them = before ? `${full(before.first, before.last)} in household ${before.hid}` : 'a numbered place in a family listed by size';
          blockers.push(`Rows ${claimed.get(id)} and ${r.row} both use the person_id ${id}, for ${them} and for ${full(c.first, c.last ?? '')} in household ${hid}. Only one of them can keep that id and its answers. Give the other a person_id nobody has used.`);
        }
        continue;
      }
      if (id) {
        claimed.set(id, r.row);
        claimedBy.set(id, { hid, first: c.first, last: c.last ?? '' });
      }
      const was = id ? known.get(id) : undefined;
      if (was?.plus_one_of) {
        blockers.push(`Row ${r.row} uses the person_id ${id}, which belongs to a guest someone named in their reply. Give this row its own person_id.`);
      } else if (was) {
        const sameName = normName(was.first) === normName(c.first) && normName(was.last) === normName(c.last ?? '');
        if (was.household_id !== hid && !sameName) {
          blockers.push(`Row ${r.row} gives the person_id ${id} to ${full(c.first, c.last ?? '')} in household ${hid}, but ${id} is ${full(was.first, was.last)} in household ${was.household_id}. Give ${c.first} a new person_id, or fix the name if it’s the same person.`);
        } else if (was.household_id !== hid) {
          moves.push({ id: was.id, name: full(was.first, was.last), from: was.household_id, to: hid });
        } else if (!sameName) {
          renames.push({ id: was.id, from: full(was.first, was.last), to: full(c.first, c.last ?? '') });
        }
      }
      const plusCell = c.plus_ones_allowed ?? '';
      const plusOnes = absent.includes('plus_ones_allowed') ? null : Math.max(0, Math.min(3, Math.floor(Number(plusCell) || 0)));
      if (plusOnes !== null && plusCell && !/^\d+$/.test(plusCell)) noteOdd('plus', r.row, 'plus_ones_allowed', plusCell, plural(plusOnes, 'guest', 'guests'));
      else if (plusOnes !== null && Number(plusCell) > 3) noteOdd('plus', r.row, 'plus_ones_allowed', plusCell, '3 guests, the most one person may bring');
      if (!absent.includes('adult_or_child') && !ageKnown) noteOdd('age', r.row, 'adult_or_child', ageCell, /child|kid/i.test(ageCell) ? 'a child' : 'an adult');
      h.people.push({
        id, row: r.row, first: c.first, last: c.last ?? '', isChild: absent.includes('adult_or_child') ? null : /child|kid/i.test(ageCell),
        plusOnes, status, cells: c,
      });
    }
    h.rows.push(r);
    drafts.set(hid, h);
  }
  if (noHousehold.length && !needed.length) {
    const one = noHousehold.length === 1;
    blockers.push(`${rowList(noHousehold)} ${one ? 'has a guest' : 'have guests'} but no household_id, so ${one ? 'that guest' : 'those guests'} would be left off the guest list. When a family’s household_id is typed only on its first row, or its cells are merged across the family’s rows, the rows under it come out empty. Fill the household_id down into every row of the family, then import again.`);
  }
  if (noFirst.length && !needed.length) {
    const one = noFirst.length === 1;
    blockers.push(`${rowList(noFirst.map((x) => x.row))} ${one ? `has the person_id ${noFirst[0].id}` : 'have a person_id'} but no first name, so ${one ? 'that person' : 'those people'} would be skipped. Put the first name back, or delete the ${one ? 'row' : 'rows'} to take ${one ? 'them' : 'those people'} off the guest list.`);
  }
  if (skipped.length && !needed.length) {
    problems.unshift(`${rowList(skipped)} ${skipped.length === 1 ? 'needs' : 'need'} a household_id and a first name (or a family_size), so ${skipped.length === 1 ? 'it was' : 'they were'} skipped.`);
  }
  for (const [nameKey, at] of blankNames) {
    if (at.length < 2) continue;
    const hid = nameKey.split('\u0000')[0];
    const r = rows.find((x) => x.row === at[0])!;
    const which = at.length === 2 ? `Rows ${at[0]} and ${at[1]} both list` : `Rows ${at.slice(0, -1).join(', ')} and ${at[at.length - 1]} all list`;
    blockers.push(`${which} ${full(r.cells.first, r.cells.last ?? '')} in household ${hid} without a person_id, so the site can’t tell them apart, and sorting the sheet could swap their answers. Give each of them their own person_id. If they’ve replied already, download the guest list sheet on the Guest list page to see which person_id is whose.`);
  }

  // Blank ids are filled only after every typed id is known, so a new number never takes one that a later row uses.
  const households: PlannedHousehold[] = [];
  /** A household's name or contact typed differently on two of its rows, of which only the first is used. */
  const differing: string[] = [];
  /** One person listed twice in a household under two person_ids, who would be counted twice. */
  const twice: string[] = [];
  /** Households the site makes person_ids for, from their household_id. */
  const madeFor = new Set([...drafts].filter(([, h]) => h.family).map(([hid]) => hid));
  for (const [hid, h] of drafts) {
    const mine = listedIn.get(hid) ?? [];
    for (const p of h.people) {
      if (p.id) continue;
      const match = mine.find((e) => !claimed.has(e.id) && normName(e.first) === normName(p.first) && normName(e.last) === normName(p.last));
      let id = match?.id;
      if (!id) madeFor.add(hid);
      for (let n = 1; !id; n++) if (!taken.has(`${hid}-${n}`) && !claimed.has(`${hid}-${n}`)) id = `${hid}-${n}`;
      claimed.set(id, p.row);
      p.id = id;
    }
    const cells = h.rows.map((r) => r.cells);
    const people = h.people as PlannedPerson[];
    // A made name greets the people still invited, so someone marked uninvited drops out of it.
    const invited = people.filter((p) => p.status === 'invited');
    households.push({
      id: hid,
      name: cells.find((m) => m.household_name)?.household_name || householdName(h.family ? cells : inNameOrder(invited.length ? invited : people), Boolean(h.family), hid),
      email: absent.includes('email') ? null : cells.find((m) => m.email)?.email ?? '',
      phone: absent.includes('phone') ? null : cells.find((m) => m.phone)?.phone ?? '',
      group: absent.includes('group') ? null : cells.find((m) => m.group)?.group || cells.find((m) => m.side)?.side || '',
      status: people.every((p) => p.status === 'uninvited') ? 'uninvited' : 'invited',
      headcount: h.family,
      people,
      dropped: [],
    });
    // The household's name and contact come from the first row that has each, so another one typed on a later
    // row, like a new email on a spouse's row, would otherwise be dropped without a word.
    const sameAs: [string, (v: string) => string][] = [
      ['household_name', normName], ['email', normEmail], ['phone', (v) => normPhone(v).replace(/^0+/, '') || v.trim()], ['group', normName],
    ];
    for (const [column, norm] of sameAs) {
      const filled = h.rows.filter((r) => (r.cells[column] ?? '').trim());
      const other = filled.find((r) => norm(r.cells[column]) !== norm(filled[0].cells[column]));
      if (other) differing.push(`Household ${hid} has the ${column} “${filled[0].cells[column]}” on row ${filled[0].row} and “${other.cells[column]}” on row ${other.row}`);
    }
    if (!h.family) {
      const byName = new Map<string, PlannedPerson[]>();
      for (const p of people) {
        const k = `${normName(p.first)}\u0000${normName(p.last)}`;
        byName.set(k, [...(byName.get(k) ?? []), p]);
      }
      for (const same of byName.values()) {
        if (same.length < 2) continue;
        twice.push(`${rowList(same.map((p) => p.row))} ${same.length === 2 ? 'both' : 'all'} list ${full(same[0].first, same[0].last)} in household ${hid}, with the person_ids ${same.map((p) => p.id).join(' and ')}`);
      }
    }
  }
  if (differing.length) {
    const shown = differing.length > 8 ? [...differing.slice(0, 8), `There are ${differing.length - 8} more like that`] : differing;
    problems.push(`${shown.join('. ')}. The site uses the one on the earlier row and drops the other. If the later one is right, put it on the earlier row instead, then import again.`);
  }
  if (twice.length) problems.push(`${twice.join('. ')}. Each row counts as a person, so ${twice.length === 1 ? 'that guest is' : 'each of them is'} counted twice. If it’s one person, delete the extra row. If they’re two people with the same name, like a parent and child, make their names different, like Jr. on one of them, a middle initial or a nickname. Otherwise the household sees the same name twice when it replies and can’t tell which answer is whose.`);
  for (const h of households) h.dropped = (listedIn.get(h.id) ?? []).filter((p) => !claimed.has(p.id));
  // An id like 1-1 reads as a date to a spreadsheet, which changes it the next time the sheet is saved. Only a
  // household new to the guest list is named, because changing the id of one that has a link could cost it its reply.
  const digitsOnly = [...drafts.keys()].filter((hid) => /^\d+$/.test(hid) && !listedIn.has(hid));
  if (digitsOnly.length) {
    const one = digitsOnly.length === 1;
    const made = digitsOnly.some((hid) => madeFor.has(hid));
    problems.push(`${one ? 'Household' : 'Households'} ${rowListOf(digitsOnly)} ${one ? 'has a household_id' : 'have household_ids'} made only of digits. ${made ? `The person_ids the site makes from ${one ? 'it' : 'them'}, like ${digitsOnly[0]}-1, look like dates to a spreadsheet` : `A person_id like ${digitsOnly[0]}-1 looks like a date to a spreadsheet`}, which can change them when the sheet is saved, and a spreadsheet can turn 001 into 1. Before you send any links, put a letter at the start, like H${digitsOnly[0]}${made ? '' : ` and H${digitsOnly[0]}-1`}.`);
  }
  // A person_id a spreadsheet already turned into a date, like 1-Sep for 9-1, comes back another way the next
  // time the sheet is saved, and the people it names then look new, with their answers left behind.
  const dated = households.filter((h) => !digitsOnly.includes(h.id)).flatMap((h) => h.people.filter((p) => !known.has(p.id) && looksLikeDate(p.id)));
  if (dated.length) {
    const at = [...new Set(dated.map((p) => p.row))];
    problems.push(`${rowList(at)} ${at.length === 1 ? 'has a person_id' : 'have person_ids'} that a spreadsheet reads as a date, like ${dated[0].id}. A spreadsheet turns an id like 9-1 into a date such as 1-Sep, and can write it another way the next time the sheet is saved, so those people would look new. Before you send any links, give each a person_id that starts with a letter, like H9-1.`);
  }
  if (oddStatus.length) {
    const where = oddStatus.length === 1 ? `Row ${oddStatus[0].row} has` : `Rows ${oddStatus.slice(0, -1).map((o) => o.row).join(', ')} and ${oddStatus[oddStatus.length - 1].row} have`;
    const values = [...new Set(oddStatus.map((o) => `“${o.value}”`))].join(', ');
    problems.push(`${where} a status the site doesn’t know (${values}), so ${oddStatus.length === 1 ? 'that person is' : 'those people are'} treated as uninvited and won’t count. The status column takes invited, uninvited or a blank.`);
  }
  problems.push(...oddCells(odd));
  return { households, problems, blockers, moves, renames, toCounted, absent };
}

interface OddCell { kind: 'event' | 'plus' | 'age' | 'children' | 'size'; row: number; column: string; value: string; read: string }
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const HOW_TO_FILL: Record<OddCell['kind'], string> = {
  event: 'Event columns take Y or N.',
  plus: 'plus_ones_allowed takes a number from 0 to 3.',
  age: 'adult_or_child takes adult or child.',
  children: 'children takes how many of the family are children, as a number.',
  size: 'family_size takes how many of the family are invited, as a whole number.',
};

/** "1", "1 and 2", or "1, 2, 3, 4, 5, 6 and 20 more". */
function rowListOf(ids: string[]): string {
  if (ids.length === 1) return ids[0];
  if (ids.length <= 8) return `${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}`;
  return `${ids.slice(0, 6).join(', ')} and ${ids.length - 6} more`;
}

/** "Row 4", "Rows 4 and 9", or "Rows 4, 5, 6 and 20 more" for a value repeated down a whole column. */
export function rowList(at: number[]): string {
  if (at.length === 1) return `Row ${at[0]}`;
  if (at.length <= 8) return `Rows ${at.slice(0, -1).join(', ')} and ${at[at.length - 1]}`;
  return `Rows ${at.slice(0, 6).join(', ')} and ${at.length - 6} more`;
}

/**
 * One line for each kind of cell the site didn't understand, naming the rows, what they hold and how each
 * was read, so "maybe" in an event column or "2 guests" in plus_ones_allowed is never read without a word.
 */
function oddCells(odd: OddCell[]): string[] {
  const lines: string[] = [];
  for (const kind of Object.keys(HOW_TO_FILL) as OddCell['kind'][]) {
    const groups = new Map<string, { column: string; value: string; read: string; rows: number[] }>();
    for (const o of odd) {
      if (o.kind !== kind) continue;
      const k = `${o.column}\u0000${o.value}\u0000${o.read}`;
      const g = groups.get(k) ?? { column: o.column, value: o.value, read: o.read, rows: [] };
      g.rows.push(o.row);
      groups.set(k, g);
    }
    if (!groups.size) continue;
    const said = [...groups.values()].map((g) => `${rowList(g.rows)} ${g.rows.length === 1 ? 'has' : 'have'} “${g.value}” in ${g.column}, read as ${g.read}.`);
    lines.push(`Some cells hold a value the site doesn’t know, so it read them its own way. ${said.join(' ')} ${HOW_TO_FILL[kind]} If that isn’t what you meant, fix the sheet and import it again.`);
  }
  return lines;
}

import { db, getSetting, loadHousehold, type Household, type Invitation, type Person, type Reply } from './db';
import { invitedTo } from './events';
// The same wording as the RSVP page, so the message after Send matches the question on the form.
import { theEvent } from '../components/event-title';
import { site, openRsvpEvent } from './config';
import { randomToken, sha256 } from './auth';
import { isDemo } from './env';
import { fullEmail, isUnnamedHousehold, markLatest, phoneDigits } from './sheet';

/**
 * The first `max` characters of a text, cut between whole characters. Cutting an emoji or another letter
 * written with two code units in half would save a broken character the database keeps differently, so a
 * reply sent twice by a double tap would no longer read as the same reply.
 */
const firstChars = (text: string, max: number) => {
  if (text.length <= max) return text;
  let out = '';
  let n = 0;
  for (const ch of text) {
    if (n++ === max) break;
    out += ch;
  }
  return out;
};
// A browser sends each line break in a text box as two characters, where the box counted one, so they
// are made one again before the text is cut to its limit.
export const clean = (v: FormDataEntryValue | null, max = 500) => firstChars(String(v ?? '').replace(/\r\n?/g, '\n').trim(), max);
/** The most each field keeps. The form's boxes take no more, so nothing typed is cut off without a word. */
export const MAX = { name: 120, guestName: 80, email: 200, phone: 40, text: 1000 } as const;
const count = (v: FormDataEntryValue | null) => Math.max(0, Math.floor(Number(v) || 0));
/** A count as people type it: 2, or 2.0 from a number box. A fraction, a minus sign or a word isn't one. */
/**
 * A guest's name is typed in one box, so it is kept whole under first, as typed. Splitting it at a space
 * would put a family name written first, or a two-word first name, in the wrong column of the caterer's list.
 */
const guestName = (v: FormDataEntryValue | null) => clean(v, MAX.guestName).replace(/\s+/g, ' ');
/** A guest saved with the name split into first and last reads the same as one saved whole. */
const fullName = (p: { first: string; last: string }) => [p.first, p.last].filter(Boolean).join(' ');
/**
 * Part of an email or phone, enough for a guest to recognize their own. A shared-password sign-in lasts until
 * after the events, so a family or office browser can show a reply to whoever uses it next.
 */
export const partEmail = (email: string) => {
  const at = email.lastIndexOf('@');
  return at > 0 ? `${email.slice(0, 1)}…${email.slice(at)}` : '…';
};
export const partPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 ? `ending in ${digits.slice(-4)}` : digits.length > 2 ? `ending in ${digits.slice(-2)}` : 'saved';
};
export const wholeNumber = (v: string) => /^\d+(\.0*)?$/.test(v.trim());
/** The most people one shared-password reply may count, adults and children together. */
export const OPEN_REPLY_MAX = 20;
const titleOf = (slug: string) => theEvent(site.events.find((e) => e.slug === slug)?.title ?? slug);

/**
 * Saved when the dietary or accessibility box is checked but nothing is typed in "Tell us what you need",
 * so the host knows to ask. The shorter wording is what earlier replies saved for a checked box.
 */
export const ACCESS_FLAG = 'Dietary or accessibility need, no details given';
const flagOnly = (v: string | null | undefined) => /^dietary or accessibility need(, no details given)?$/i.test((v ?? '').trim());
/** What a guest typed about their need, for filling the box in again. A checked box with nothing typed shows an empty box. */
export const accessDetail = (saved: string | null | undefined) => (saved && !flagOnly(saved) ? saved : '');
/**
 * The accommodations to save from a form. Without JavaScript the "Tell us what you need" box shows even
 * when the checkbox isn't checked, so words typed there count on their own. With JavaScript the box is
 * switched off while the checkbox is clear, so it sends nothing.
 */
export function accessNote(form: FormData): string | null {
  const detail = clean(form.get('access_detail'), MAX.text);
  if (detail) return detail;
  return form.get('access') ? ACCESS_FLAG : null;
}

// Letters of scripts written right to left: Hebrew, Arabic, Syriac, Thaana, N'Ko, Samaritan and their kin.
const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;
/**
 * A name in a script written right to left, set apart so it keeps its own direction inside an English
 * sentence. Without this, the comma between two Hebrew or Arabic names takes their direction and the
 * browser shows the two names swapped. A name in a left-to-right script comes back as it is.
 */
export const ownDirection = (name: string) => (RIGHT_TO_LEFT.test(name) ? `\u2068${name}\u2069` : name);
/** A list joined by the site, like "Dana, Avi and Noa", with each name set apart as ownDirection does. */
export const ownDirections = (text: string) => text.split(/(, | and | & )/).map((part, i) => (i % 2 ? part : ownDirection(part))).join('');
/** "Pat", "Pat and Sam", "Pat, Sam and Lee". Each name keeps its own direction (ownDirection). */
export const joinNames = (list: string[]) => {
  const names = list.map(ownDirection);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

/**
 * How a person is named to their own household: by first name, or by full name when someone else listed
 * in the household has the same first name, like a parent and a child both called David.
 */
export function nameIn(p: Person, people: Person[]): string {
  const same = (x: Person) => x.id !== p.id && !x.plus_one_of && x.first.trim().toLowerCase() === p.first.trim().toLowerCase();
  return people.some(same) ? `${p.first} ${p.last}`.trim() : p.first;
}

/**
 * How a guest someone brings is named on the page when their name wasn't given. `count` is how many
 * unnamed guests of the same person this one label stands for, so two read "your 2 guests" and not
 * "your guest and your guest".
 */
export const guestLabel = (guest: Person, host: Person | undefined, solo: boolean, people: Person[] = [], count = 1) => {
  const named = `${guest.first} ${guest.last}`.trim();
  if (named) return named;
  const guests = count > 1 ? `${count} guests` : 'guest';
  if (solo) return `your ${guests}`;
  return host ? `${nameIn(host, people)}’s ${guests}` : count > 1 ? guests : 'a guest';
};

/**
 * One line for each event about who is coming, for the thank-you page and the read-only summary
 * shown once replies close. Guests someone brings are listed with the events that person said yes to.
 */
export function replyLines(
  events: { slug: string; title: string }[], people: Person[], invitations: Invitation[],
  replies: { person_id: string; event: string; attending: number }[], counted: boolean,
): { title: string; text: string }[] {
  const listed = people.filter((p) => !p.plus_one_of);
  const solo = listed.length === 1;
  const said = (id: string, slug: string) => replies.find((r) => r.person_id === id && r.event === slug)?.attending;
  return events.map((e) => {
    const who = listed.filter((p) => invitedTo(invitations, p, e.slug));
    if (who.every((p) => said(p.id, e.slug) === undefined)) return { title: e.title, text: 'No answer yet' };
    if (counted) {
      const yes = who.filter((p) => said(p.id, e.slug) === 1);
      if (!yes.length) return { title: e.title, text: 'No one is coming' };
      // A family whose places include adults and children said how many of each are coming, so it reads back that way.
      if (!who.some((p) => p.is_child) || who.every((p) => p.is_child)) return { title: e.title, text: `${yes.length} coming` };
      const grown = yes.filter((p) => !p.is_child).length;
      const kids = yes.length - grown;
      const parts = [grown ? `${grown} ${grown === 1 ? 'adult' : 'adults'}` : '', kids ? `${kids} ${kids === 1 ? 'child' : 'children'}` : ''].filter(Boolean);
      return { title: e.title, text: `${joinNames(parts)} coming` };
    }
    const names: string[] = [];
    for (const p of who) {
      if (said(p.id, e.slug) !== 1) continue;
      names.push(solo ? 'You' : nameIn(p, listed));
      const brought = people.filter((x) => x.plus_one_of === p.id && said(x.id, e.slug) === 1);
      const unnamed = brought.filter((g) => !`${g.first} ${g.last}`.trim());
      for (const g of brought) if (!unnamed.includes(g)) names.push(guestLabel(g, p, solo, listed));
      if (unnamed.length) names.push(guestLabel(unnamed[0], p, solo, listed, unnamed.length));
    }
    if (!names.length) return { title: e.title, text: solo ? 'You’re not coming' : 'No one is coming' };
    if (!solo) return { title: e.title, text: joinNames(names) };
    return { title: e.title, text: names.length === 1 ? 'You’re coming' : `${joinNames(names)} are coming` };
  });
}

/**
 * A note kept in the browser after a shared-password reply, so a guest who comes back sees that they
 * already replied instead of a blank form. It holds the day and the sign-in it was sent from, and
 * counts only while that same sign-in lasts, so the next person to sign in on a shared device doesn't
 * see it. Only this site can set it, and changing it by hand fools nobody but that browser.
 */
export function repliedNote(url: URL) {
  return {
    name: url.protocol === 'https:' ? '__Host-replied' : 'replied',
    options: { path: '/', httpOnly: true, secure: url.protocol === 'https:', sameSite: 'lax' as const },
  };
}
/** The note's value: the day in the event's time zone, the sign-in, and whether the guest left a way to reach them. */
export function repliedValue(signIn: string, reachable: boolean, now = Date.now()): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: site.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return `${day}.${signIn}.${reachable ? 'r' : 'u'}`;
}
/** The day this sign-in last sent a shared-password reply, or null. */
export function readReplied(value: string | undefined, signIn: string | undefined): { day: string; reachable: boolean } | null {
  const m = /^(\d{4}-\d{2}-\d{2})\.([\w-]+)\.([ru])$/.exec(value ?? '');
  return m && signIn && m[2] === signIn ? { day: m[1], reachable: m[3] === 'r' } : null;
}

export async function rsvpOpen(): Promise<boolean> {
  return (await getSetting('rsvp_closed')) !== '1';
}

/** Whether the "reply by" date is behind us where the event is. Replies stay open until the hosts close them. */
export function replyByPassed(now = Date.now()): boolean {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: site.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return today > site.rsvpBy;
}

const dayWhereEventIs = (now: number) => new Intl.DateTimeFormat('en-CA', { timeZone: site.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
/** Whether the last of all the events is over, from the day after it where the event is. */
export const everyEventOver = (now = Date.now()) => site.events.length > 0 && site.events.every((e) => e.date < dayWhereEventIs(now));

/**
 * Whether every event a visitor can reply for is over: a household's own invited events, or the one event
 * the shared password takes replies for. From the day after the last of them, where the event is, the reply
 * form is gone even while the hosts leave replies open, so nobody is asked about a day that has passed.
 */
export function eventsOver(view: { household: Household | null; people: Person[]; invitations: Invitation[]; events: { slug: string; date: string }[] }, now = Date.now()): boolean {
  const today = dayWhereEventIs(now);
  const listed = view.people.filter((p) => !p.plus_one_of);
  const asked = view.household
    ? view.events.filter((e) => listed.some((p) => invitedTo(view.invitations, p, e.slug)))
    : openRsvpEvent ? [openRsvpEvent] : [];
  return asked.length > 0 && asked.every((e) => e.date < today);
}

/**
 * Whether a household has answered every question on its form. A household invited to one more event,
 * or given one more person, after replying is asked again. So is one whose note or accommodations a
 * guest list change cleared (needs_reconfirm), so nobody counts on a need that was lost. A household
 * with nobody left on the guest list, or invited to no event yet, has answered nothing, so it is never
 * thanked for a reply it didn't send.
 */
export function householdAnswered(view: { household: Household | null; people: Person[]; invitations: Invitation[]; replies: { person_id: string; event: string }[]; events: { slug: string }[] }): boolean {
  const listed = view.people.filter((p) => !p.plus_one_of);
  return !!view.household && listed.length > 0 && !nothingToAnswer(view) && !view.household.needs_reconfirm
    && listed.every((p) => view.events.every((e) => !invitedTo(view.invitations, p, e.slug) || view.replies.some((r) => r.person_id === p.id && r.event === e.slug)));
}

/** Whether a household has people on the guest list but none of them is invited to any event yet. */
export function nothingToAnswer(view: { household: Household | null; people: Person[]; invitations: Invitation[]; events: { slug: string }[] }): boolean {
  const listed = view.people.filter((p) => !p.plus_one_of);
  return !!view.household && listed.length > 0 && !listed.some((p) => view.events.some((e) => invitedTo(view.invitations, p, e.slug)));
}

/**
 * The household's name as it reads after "Welcome,". A name like "The Lee family" reads "Lee family"
 * there. Any other name that starts with "the" keeps it, in lowercase, because "Park household" or
 * "Cohens" alone sounds cut short: "Welcome, the Park household", "Welcome, the Cohens". A household
 * the sheet gave no name at all is greeted with "Welcome" alone, so this is empty.
 */
export function greetingName(name: string): string {
  const n = name.trim();
  if (isUnnamedHousehold(n)) return '';
  if (/^the\s/i.test(n)) return /\bfamil(y|ies)$/i.test(n) ? n.slice(4).trim() : `the ${n.slice(4).trim()}`;
  return n;
}

export interface HouseholdSave {
  missing: string[];
  /** The form fields of the questions `missing` names, in the same order, so the page can mark each one. */
  invalid?: string[];
  /** Set when nothing was saved: someone else saved first, or replies closed while the form was open. */
  stale?: 'changed' | 'closed';
  /**
   * The demo saves nothing, so it gets back what would have been saved, for a thank-you page that
   * matches what the visitor just sent.
   */
  preview?: { coming: number; guests: Person[]; replies: { person_id: string; event: string; attending: number }[] };
  /** Set when nothing was saved because `mayWrite` said no, as when a household has saved too often today. */
  limited?: boolean;
  /** Set when this save lost a race to an identical one, so nothing was written and the save `mayWrite` took can go back. */
  unchanged?: boolean;
}

/**
 * Saves a household's reply. A household can only answer for its own listed people and the events
 * each person is invited to: anything else in the form is ignored.
 * `replies` are the household's saved answers, when the page already has them. A reply that matches
 * them, and the guests, need and note already saved, writes nothing, because every write counts
 * against the database's free daily limit that every sign-in shares.
 * `mayWrite` is asked once, only when the reply is complete and would change something, so a cap on
 * saves isn't used up by a form sent with questions still open.
 */
export async function saveHouseholdReply(
  household: Household, people: Person[], invitations: Invitation[], form: FormData,
  opts: { replies?: Reply[]; mayWrite?: () => Promise<boolean> } = {},
): Promise<HouseholdSave> {
  const listed = people.filter((p) => !p.plus_one_of);
  // A household whose people were all taken off has nobody to answer for, so nothing is saved for it.
  if (!listed.length) return { missing: ['someone on the invitation'] };
  // Nor does one whose people are invited to no event yet, which would otherwise be saved as a no.
  if (!site.events.some((e) => listed.some((p) => invitedTo(invitations, p, e.slug)))) return { missing: ['an event on the invitation'] };
  const missing: string[] = [];
  const invalid: string[] = [];
  const add = (what: string, field: string) => { missing.push(what); invalid.push(field); };
  const counted = !!household.headcount;
  const who = (p: Person) => nameIn(p, listed);
  // A family listed without names gives a number for each event instead of an answer for each person.
  const answeredBy = counted ? null : listed.find((p) => p.id === form.get('by'));
  if (!counted && !answeredBy) add('who is answering', 'by');

  const answers: { person: string; event: string; attending: number }[] = [];
  for (const { slug } of site.events) {
    const places = listed.filter((p) => invitedTo(invitations, p, slug));
    if (!places.length) continue;
    if (counted) {
      // A family whose places include both adults and children says how many of each are coming, so
      // the caterer's list never guesses which places are children. A form opened before the page asked
      // that way sends one number, which still fills the places in order.
      const grown = places.filter((p) => !p.is_child);
      const kids = places.filter((p) => p.is_child);
      const split = grown.length > 0 && kids.length > 0 && !(form.has(`n:${slug}`) && !form.has(`n:${slug}:adults`) && !form.has(`n:${slug}:children`));
      const groups = split
        ? [{ list: grown, field: `n:${slug}:adults`, word: 'adults' }, { list: kids, field: `n:${slug}:children`, word: 'children' }]
        : [{ list: places, field: `n:${slug}`, word: '' }];
      for (const g of groups) {
        const raw = String(form.get(g.field) ?? '').trim();
        const n = wholeNumber(raw) ? Number(raw) : NaN;
        if (!(n >= 0 && n <= g.list.length)) {
          // 1.5 is below the limit, so it is told it needs a whole number rather than a smaller one. A number
          // over the limit and -1 are both told the same range, as the page's own check says.
          const at = `for ${g.word ? `the ${g.word} at ` : ''}${titleOf(slug)}`;
          add(raw === '' ? `how many ${g.word ? `${g.word} are` : 'are'} coming to ${titleOf(slug)}`
            : wholeNumber(raw.replace(/^-/, '')) ? `a number from 0 to ${g.list.length} ${at}` : `a whole number from 0 to ${g.list.length} ${at}`, g.field);
          continue;
        }
        g.list.forEach((p, i) => answers.push({ person: p.id, event: slug, attending: i < n ? 1 : 0 }));
      }
      continue;
    }
    for (const p of places) {
      const v = form.get(`a:${p.id}:${slug}`);
      // Someone answering only for themselves sees "Will you be there?", not their own name.
      if (v !== 'yes' && v !== 'no') add(`${listed.length === 1 ? 'your answer' : who(p)} for ${titleOf(slug)}`, `a:${p.id}:${slug}`);
      else answers.push({ person: p.id, event: slug, attending: v === 'yes' ? 1 : 0 });
    }
  }
  // Each guest a person may bring is a yes or no question, asked once that person says yes to something.
  // A second or third guest is asked about only after a yes to the one before. A name typed without an
  // answer counts as a yes, because without JavaScript the name box shows beside the question. Without
  // JavaScript every guest question shows too, so a yes to a later guest means the ones before it are
  // coming as well, and a guest named there is never dropped without a word. A no to an earlier guest
  // beside that yes can't both be right, so the earlier question is asked again instead of guessed.
  const bringing = new Map<string, boolean>();
  for (const p of listed) {
    if (!answers.some((a) => a.person === p.id && a.attending)) continue;
    const yesTo = (n: number) => {
      const v = form.get(`bring:${p.id}:${n}`);
      return v === 'yes' || (v !== 'no' && !!clean(form.get(`plus:${p.id}:${n}`), MAX.guestName));
    };
    let last = 0;
    for (let n = 1; n <= p.plus_ones; n++) if (yesTo(n)) last = n;
    for (let n = 1; n <= p.plus_ones; n++) {
      if (n > last && n > 1 && !bringing.get(`${p.id}:${n - 1}`)) break;
      const v = form.get(`bring:${p.id}:${n}`);
      const whether = `whether ${listed.length === 1 ? 'you’re' : `${who(p)} is`} bringing ${n === 1 ? 'a guest' : 'another guest'}`;
      if (n < last && v === 'no') add(`${whether}, since ${listed.length === 1 ? 'you' : who(p)} said no here but yes to a later guest`, `bring:${p.id}:${n}`);
      else if (n <= last) bringing.set(`${p.id}:${n}`, true);
      else if (v === 'no') bringing.set(`${p.id}:${n}`, false);
      else add(whether, `bring:${p.id}:${n}`);
    }
  }
  if (missing.length) return { missing, invalid };
  const coming = answers.some((a) => a.attending) ? 1 : 0;
  // The demo shows every step but keeps the made-up answers as they were.
  if (isDemo()) {
    const guests: Person[] = [];
    const replies = answers.map((a) => ({ person_id: a.person, event: a.event, attending: a.attending }));
    for (const p of listed) {
      for (let n = 1; n <= p.plus_ones; n++) {
        if (!bringing.get(`${p.id}:${n}`)) continue;
        const id = `${p.id}-g${n}`;
        guests.push({ ...p, id, first: guestName(form.get(`plus:${p.id}:${n}`)), last: '', is_child: 0, plus_one_of: p.id, plus_ones: 0 });
        for (const a of answers.filter((x) => x.person === p.id && x.attending)) replies.push({ person_id: id, event: a.event, attending: a.attending });
      }
    }
    return { missing: [], preview: { coming, guests, replies } };
  }

  const d = db();
  // A guest comes to the same events as the person who brought them, so they share that person's invitations.
  // Guest ids are built from the host's id, so an imported person, in another household or this one, could
  // carry the same id. Only this household's own named guests are written again below, so any other person
  // with that id is skipped, and one reply can never rename someone or answer twice for them.
  // D1 takes at most 100 values in one statement, so a big household is looked up in parts.
  const candidates = listed.flatMap((p) => Array.from({ length: p.plus_ones }, (_, i) => `${p.id}-g${i + 1}`));
  const taken = new Set<string>();
  for (let i = 0; i < candidates.length; i += 90) {
    const part = candidates.slice(i, i + 90);
    const rows = await d.prepare(`SELECT id FROM people WHERE NOT (household_id = ? AND plus_one_of IS NOT NULL) AND id IN (${part.map(() => '?').join(',')})`).bind(household.id, ...part).all<{ id: string }>();
    for (const r of rows.results) taken.add(r.id);
  }

  // Only a yes for someone who is coming adds a guest, so a name left in a hidden box isn't saved.
  // A guest whose name isn't known yet is saved without one and still counts.
  const guests: { id: string; host: string; n: number; first: string; last: string }[] = [];
  for (const p of listed) {
    for (let n = 1; n <= p.plus_ones; n++) {
      const id = `${p.id}-g${n}`;
      if (!bringing.get(`${p.id}:${n}`) || taken.has(id)) continue;
      guests.push({ id, host: p.id, n, first: guestName(form.get(`plus:${p.id}:${n}`)), last: '' });
      for (const a of answers.filter((x) => x.person === p.id && x.attending)) answers.push({ person: id, event: a.event, attending: a.attending });
    }
  }
  const before = clean(form.get('rev'), 40);
  // Someone who says no to everything isn't asked about their guest, so a guest they named stays on file,
  // without any answers, and is filled in again if they change their reply to yes.
  const declining = listed.filter((p) => p.plus_ones > 0 && !answers.some((a) => a.person === p.id && a.attending)).map((p) => p.id);
  const access = coming ? accessNote(form) : null;
  const note = clean(form.get('note'), MAX.text) || null;
  // Whether this form says exactly what a saved reply already says. Its version isn't compared, so a form
  // sent twice by a double tap, whose second copy carries the version from before the first save, ends on
  // the thank-you page instead of reading as someone else's change.
  const sameAsSaved = (h: Household, saved: Person[], replies: Reply[]) => {
    if (h.coming !== coming || h.access_note !== access || h.note !== note || h.changed_by_id !== (answeredBy?.id ?? null) || h.needs_reconfirm) return false;
    const ids = new Set(listed.map((p) => p.id));
    if (saved.filter((x) => !x.plus_one_of).length !== ids.size || !saved.every((x) => x.plus_one_of || ids.has(x.id))) return false;
    const kept = saved.filter((x) => x.plus_one_of && ids.has(x.plus_one_of) && !declining.includes(x.plus_one_of));
    const sameGuests = kept.length === guests.length
      && guests.every((g) => kept.some((x) => x.id === g.id && fullName(x) === g.first));
    const answered = new Set([...ids, ...saved.filter((x) => x.plus_one_of && ids.has(x.plus_one_of)).map((x) => x.id)]);
    const stored = replies.filter((r) => answered.has(r.person_id));
    const sameAnswers = stored.length === answers.length
      && answers.every((a) => stored.some((r) => r.person_id === a.person && r.event === a.event && r.attending === a.attending));
    return sameGuests && sameAnswers;
  };
  if (opts.replies && sameAsSaved(household, people, opts.replies)) return { missing: [] };
  if (opts.mayWrite && !(await opts.mayWrite())) return { missing: [], limited: true };

  // Every statement after the first runs only if the first one claimed this save. The first one
  // succeeds only when nobody else has saved since this form was opened and replies are still open.
  const after = randomToken(9);
  const mine = 'EXISTS (SELECT 1 FROM households WHERE id = ? AND rev = ?)';
  const answering = "SELECT id FROM people WHERE household_id = ? AND status = 'invited' AND plus_one_of IS NULL";
  // D1 takes at most 100 values in one statement, so the people declining go in as one list of values.
  const keepGuests = declining.length ? ' AND plus_one_of NOT IN (SELECT value FROM json_each(?))' : '';
  // A form opened before an import lowered how many guests someone may bring would lose a guest it names
  // without a word, so the whole save is refused instead and the page shows the reply as it is now.
  const mostGuests = JSON.stringify([...new Map(guests.map((g) => [g.host, g.n])).entries()]);
  const stmts: D1PreparedStatement[] = [
    d.prepare(
      `UPDATE households SET rev = ? WHERE id = ? AND COALESCE(rev, '') = ?
       AND NOT EXISTS (SELECT 1 FROM settings WHERE key = 'rsvp_closed' AND value = '1')
       AND NOT EXISTS (SELECT 1 FROM json_each(?) j JOIN people p ON p.id = json_extract(j.value, '$[0]') WHERE p.plus_ones < json_extract(j.value, '$[1]'))`,
    ).bind(after, household.id, before, mostGuests),
    // Answers and guests are removed and written again, so a guest whose name was cleared is gone and nothing
    // needs a long list of ids. Someone taken off the guest list keeps their answers and their named guest,
    // so adding them back to the sheet brings both back. Only the people this form answers for are cleared.
    d.prepare(
      `DELETE FROM replies WHERE person_id IN (SELECT id FROM people WHERE household_id = ? AND (plus_one_of IS NULL AND status = 'invited' OR plus_one_of IN (${answering})))
       AND ${mine}`,
    ).bind(household.id, household.id, household.id, after),
    d.prepare(`DELETE FROM people WHERE plus_one_of IN (${answering})${keepGuests} AND ${mine}`).bind(household.id, ...(declining.length ? [JSON.stringify(declining)] : []), household.id, after),
  ];
  for (const g of guests) {
    stmts.push(d.prepare(
      // Checked against what's saved now, so an import that lowered plus_ones_allowed while this form was
      // open isn't undone by a guest it just took off.
      `INSERT INTO people (id, household_id, first, last, plus_one_of, sort) SELECT ?, ?, ?, ?, ?, 900 + ? WHERE ${mine}
       AND EXISTS (SELECT 1 FROM people WHERE id = ? AND plus_ones >= ?)
       ON CONFLICT(id) DO NOTHING`,
    ).bind(g.id, household.id, g.first, g.last, g.host, g.n, household.id, after, g.host, g.n));
  }
  // A reply for a guest whose row wasn't written (its id belongs to another household) finds no person and is skipped.
  for (const a of answers) {
    stmts.push(d.prepare(
      `INSERT INTO replies (person_id, event, attending) SELECT ?, ?, ? WHERE ${mine}
       AND EXISTS (SELECT 1 FROM people WHERE id = ? AND household_id = ?)`,
    ).bind(a.person, a.event, a.attending, household.id, after, a.person, household.id));
  }
  stmts.push(d.prepare(
    `UPDATE households SET coming = ?, access_note = ?, note = ?, changed_by = ?, changed_by_id = ?, needs_reconfirm = NULL, changed_at = datetime('now') WHERE id = ? AND rev = ?`,
  ).bind(coming, access, note, answeredBy?.first ?? null, answeredBy?.id ?? null, household.id, after));
  const [claim] = await d.batch(stmts);
  if (claim.meta.changes) return { missing: [] };
  if (!(await rsvpOpen())) return { missing: [], stale: 'closed' };
  // Two copies of one form sent at once both pass the check above, and the second loses the race to the
  // first. When what is saved now is what this one says, nothing was lost, so it counts as saved.
  const now = await loadHousehold(household.id);
  if (now && sameAsSaved(now.household, now.people, now.replies)) return { missing: [], unchanged: true };
  return { missing: [], stale: 'changed' };
}

/**
 * Saves a reply from someone who signed in with the shared password, for the public events.
 * Every reply is kept as its own row. The admin page counts only the newest reply with the same email
 * or phone, or from the same sign-in under the same name (markLatest), so a guest changes their reply by
 * sending the form again. `signIn` is the sign-in's own id, kept only as a fingerprint. Anyone with the
 * password could type someone else's email the same way, so the older reply stays on the admin page and
 * in the CSV, marked with the name on the reply that replaced it.
 */
export async function saveOpenReply(form: FormData, mayCreate = true, signIn?: string): Promise<{ missing: string[]; invalid?: string[]; at?: string[]; created?: boolean; limited?: boolean; stale?: 'closed' }> {
  const name = clean(form.get('name'), MAX.name);
  const email = clean(form.get('email'), MAX.email).toLowerCase();
  const phone = clean(form.get('phone'), MAX.phone);
  const attending = form.get('attending') === 'yes' ? 1 : form.get('attending') === 'no' ? 0 : null;
  const adults = count(form.get('adults'));
  const children = site.rsvp.askChildren ? count(form.get('children')) : 0;
  // Listed in the order the form asks them.
  // `invalid` names the form fields to mark, so every question the message lists is marked on the page.
  // `at` is the first field of each question, in the order of `missing`, for the list's links.
  const missing: string[] = [];
  const invalid: string[] = [];
  const at: string[] = [];
  const add = (what: string, ...fields: string[]) => { missing.push(what); invalid.push(...fields); at.push(fields[0]); };
  const counts = site.rsvp.askChildren ? ['adults', 'children'] : ['adults'];
  if (attending === null) add('whether you’re coming', 'attending');
  if (!name) add('your name', 'name');
  // Someone who can't come needn't say how to reach them, though without it they can't change the reply later.
  if (attending !== 0 && !email && !phone) add('an email or phone number', 'email', 'phone');
  if (email && !fullEmail(email)) add('a full email address', 'email');
  // "call me" or "12" fills the box but gives the hosts no way to reach the guest when plans change.
  if (phone && !phoneDigits(phone)) add('a full phone number', 'phone');
  // A count like 1.5 would otherwise be saved as 1 without a word, where the household form asks again.
  // Only the box that holds it is marked, so a 0 left in Children isn't read out as wrong beside 1.5 adults.
  const notWhole = counts.filter((k) => String(form.get(k) ?? '').trim() !== '' && !wholeNumber(String(form.get(k))));
  if (attending === 1 && notWhole.length) add('a whole number for how many are coming', ...notWhole);
  else if (attending === 1 && adults + children === 0) add('how many are coming', ...counts);
  if (attending === 1 && adults + children > OPEN_REPLY_MAX) add(`a smaller count, since one reply can count up to ${OPEN_REPLY_MAX} people in all (send another reply for the rest of a bigger group)`, ...counts);
  if (missing.length) return { missing, invalid, at };
  if (!mayCreate) return { missing: [], limited: true };
  if (isDemo()) return { missing: [], created: false };

  // Replies may have closed since the page checked, so the insert checks again as it saves.
  const res = await db().prepare(
    `INSERT INTO open_replies (id, name, email, phone, attending, adults, children, access_note, note, sign_in, event) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'rsvp_closed' AND value = '1')`,
  ).bind(`o-${randomToken(9)}`, name, email || null, phone || null, attending, attending ? adults : 0, attending ? children : 0,
    attending ? accessNote(form) : null, clean(form.get('note'), MAX.text) || null, signIn ? await signInMark(signIn) : null,
    openRsvpEvent?.slug ?? null).run();
  return res.meta.changes ? { missing: [], created: true } : { missing: [], created: false, stale: 'closed' };
}

/** The fingerprint a shared-password reply keeps of the sign-in it came from, never the sign-in's own id. */
const signInMark = async (signIn: string) => (await sha256(`reply-sign-in:${signIn}`)).slice(0, 32);

export interface SentOpenReply { name: string; email: string | null; phone: string | null; attending: number; adults: number; children: number; access_note: string | null; note: string | null }
/**
 * The newest shared-password reply sent from this sign-in for the event that takes them now, so the guest
 * can see what they sent and change it without typing it all again. Only the browser that sent it holds that
 * sign-in. A reply for an event that took them before belongs to that event, so it is never shown as this one's.
 */
export async function lastOpenReplyFrom(signIn: string): Promise<SentOpenReply | null> {
  if (!openRsvpEvent) return null;
  return db().prepare('SELECT name, email, phone, attending, adults, children, access_note, note FROM open_replies WHERE sign_in = ? AND (event IS NULL OR event = ?) ORDER BY created_at DESC, rowid DESC LIMIT 1')
    .bind(await signInMark(signIn), openRsvpEvent.slug).first<SentOpenReply>();
}

/**
 * Whether a changed reply is still the guest's who sent the earlier one, so "Keep" may carry that guest's
 * need and note into it. That is the same test the admin page uses to count the newer reply in place of the
 * earlier one (markLatest). When someone else types their own name over the earlier reply on a shared
 * browser, both replies count, and the earlier guest's health details and private words must never be saved
 * under the newer name, where the caterer's list and the CSV would show them.
 */
export function keepsFor(earlier: SentOpenReply, form: FormData): boolean {
  const newer = { name: clean(form.get('name'), MAX.name), email: clean(form.get('email'), MAX.email).toLowerCase() || null, phone: clean(form.get('phone'), MAX.phone) || null, sign_in: 'this' };
  return !!markLatest([newer, { ...earlier, sign_in: 'this' }])[1].replacedBy;
}

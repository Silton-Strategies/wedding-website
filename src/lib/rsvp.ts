import { db, getSetting, type Household, type Invitation, type Person } from './db';
import { invitedTo } from './events';
import { site } from './config';
import { randomToken } from './auth';
import { isDemo } from './env';

export const clean = (v: FormDataEntryValue | null, max = 500) => String(v ?? '').trim().slice(0, max);
const count = (v: FormDataEntryValue | null) => Math.max(0, Math.min(20, Math.floor(Number(v) || 0)));
const titleOf = (slug: string) => site.events.find((e) => e.slug === slug)?.title ?? slug;

export async function rsvpOpen(): Promise<boolean> {
  return (await getSetting('rsvp_closed')) !== '1';
}

/**
 * Saves a household's reply. A household can only answer for its own listed people and the events
 * each person is invited to: anything else in the form is ignored. Returns the questions still missing.
 */
export async function saveHouseholdReply(household: Household, people: Person[], invitations: Invitation[], form: FormData): Promise<string[]> {
  const listed = people.filter((p) => !p.plus_one_of);
  const missing: string[] = [];
  const counted = !!household.headcount;
  // A family listed without names gives a number for each event instead of an answer for each person.
  const answeredBy = counted ? null : listed.find((p) => p.id === form.get('by'));
  if (!counted && !answeredBy) missing.push('who is answering');

  const answers: { person: string; event: string; attending: number }[] = [];
  for (const { slug } of site.events) {
    const places = listed.filter((p) => invitedTo(invitations, p, slug));
    if (!places.length) continue;
    if (counted) {
      const raw = String(form.get(`n:${slug}`) ?? '').trim();
      const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
      if (!(n >= 0 && n <= places.length)) { missing.push(`how many are coming to the ${titleOf(slug)}`); continue; }
      places.forEach((p, i) => answers.push({ person: p.id, event: slug, attending: i < n ? 1 : 0 }));
      continue;
    }
    for (const p of places) {
      const v = form.get(`a:${p.id}:${slug}`);
      // Someone answering only for themselves sees "Will you be there?", not their own name.
      if (v !== 'yes' && v !== 'no') missing.push(`${listed.length === 1 ? 'your answer' : p.first} for the ${titleOf(slug)}`);
      else answers.push({ person: p.id, event: slug, attending: v === 'yes' ? 1 : 0 });
    }
  }
  if (missing.length) return missing;
  // The demo shows every step but keeps the made-up answers as they were.
  if (isDemo()) return [];
  const coming = answers.some((a) => a.attending) ? 1 : 0;

  const stmts: D1PreparedStatement[] = [];
  const d = db();
  // A named guest comes to the same events as the person who brought them, so they share that person's invitations.
  // Guest ids are built from the host's id, so an imported person in another household could carry the same id.
  // Such an id is skipped, so one household's reply can never rename or answer for another household's guest.
  const candidates = listed.flatMap((p) => Array.from({ length: p.plus_ones }, (_, i) => `${p.id}-g${i + 1}`));
  const takenRows = candidates.length
    ? (await d.prepare(`SELECT id FROM people WHERE household_id != ? AND id IN (${candidates.map(() => '?').join(',')})`).bind(household.id, ...candidates).all<{ id: string }>()).results
    : [];
  const taken = new Set(takenRows.map((r) => r.id));
  const keepPlus: string[] = [];
  for (const p of listed) {
    // Without JavaScript the guest's name box stays on the page, so a host who said no to everything can still send a name.
    const hostComing = answers.some((a) => a.person === p.id && a.attending);
    for (let n = 1; n <= p.plus_ones; n++) {
      const id = `${p.id}-g${n}`;
      const name = hostComing ? clean(form.get(`plus:${p.id}:${n}`), 80) : '';
      if (!name || taken.has(id)) continue;
      keepPlus.push(id);
      const [first, ...rest] = name.split(/\s+/);
      stmts.push(d.prepare(
        `INSERT INTO people (id, household_id, first, last, plus_one_of, sort) VALUES (?, ?, ?, ?, ?, 900 + ?)
         ON CONFLICT(id) DO UPDATE SET first = excluded.first, last = excluded.last, status = 'invited'
         WHERE people.household_id = excluded.household_id`,
      ).bind(id, household.id, first, rest.join(' '), p.id, n));
      for (const a of answers.filter((x) => x.person === p.id)) answers.push({ person: id, event: a.event, attending: a.attending });
    }
  }
  const placeholders = keepPlus.map(() => '?').join(',');
  stmts.unshift(
    d.prepare(`DELETE FROM people WHERE household_id = ? AND plus_one_of IS NOT NULL${keepPlus.length ? ` AND id NOT IN (${placeholders})` : ''}`).bind(household.id, ...keepPlus),
    d.prepare('DELETE FROM replies WHERE person_id IN (SELECT id FROM people WHERE household_id = ?)').bind(household.id),
  );
  for (const a of answers) stmts.push(d.prepare('INSERT INTO replies (person_id, event, attending) VALUES (?, ?, ?)').bind(a.person, a.event, a.attending));
  stmts.push(d.prepare(
    `UPDATE households SET coming = ?, access_note = ?, note = ?, changed_by = ?, changed_at = datetime('now') WHERE id = ?`,
  ).bind(coming, coming ? clean(form.get('access')) || null : null, clean(form.get('note'), 1000) || null, answeredBy?.first ?? null, household.id));
  await d.batch(stmts);
  return [];
}

/**
 * Saves a reply from someone who signed in with the shared password, for the public events.
 * Every reply is kept as its own row, so nobody can replace another guest's answer by typing their
 * email. The admin page counts only the newest reply with the same name and the same email or phone.
 */
export async function saveOpenReply(form: FormData, mayCreate = true): Promise<{ missing: string[]; created?: boolean; limited?: boolean }> {
  const name = clean(form.get('name'), 120);
  const email = clean(form.get('email'), 200).toLowerCase();
  const phone = clean(form.get('phone'), 40);
  const attending = form.get('attending') === 'yes' ? 1 : form.get('attending') === 'no' ? 0 : null;
  const adults = count(form.get('adults'));
  const children = site.rsvp.askChildren ? count(form.get('children')) : 0;
  // Listed in the order the form asks them.
  const missing: string[] = [];
  if (attending === null) missing.push('whether you’re coming');
  if (!name) missing.push('your name');
  if (!email && !phone) missing.push('an email or phone number');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) missing.push('a full email address');
  if (attending === 1 && adults + children === 0) missing.push('how many are coming');
  if (missing.length) return { missing };
  if (!mayCreate) return { missing: [], limited: true };
  if (isDemo()) return { missing: [], created: false };

  await db().prepare(
    `INSERT INTO open_replies (id, name, email, phone, attending, adults, children, access_note, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(`o-${randomToken(9)}`, name, email || null, phone || null, attending, attending ? adults : 0, attending ? children : 0,
    attending ? clean(form.get('access'), 300) || null : null, clean(form.get('note'), 1000) || null).run();
  return { missing: [], created: true };
}

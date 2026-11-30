import type { APIRoute } from 'astro';
import { summary, toCsv, answererName, guestListSheet, householdStatuses } from '../../../lib/admin';
import { SLUGS, site } from '../../../lib/config';
import { textPhone } from '../../../lib/sheet';

/**
 * The database keeps times in UTC. A spreadsheet sorted by day should match the host's own calendar, so
 * times are written in the event's time zone, in a form that sorts correctly as text.
 */
const local = (t: string | null) => {
  if (!t) return '';
  const when = new Date(`${t.replace(' ', 'T')}Z`);
  if (Number.isNaN(when.getTime())) return t;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: site.timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(when).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};
const zone = `(${site.timeZone} time)`;
/**
 * Excel opens a CSV without a byte order mark in the computer's own encoding, which turns "Zoë" into "ZoÃ«".
 * The mark tells it the file is UTF-8, and the guest list import reads past it.
 */
const csvFile = (text: string, name: string) => new Response(`﻿${text}`, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` } });

/** CSV downloads for the caterer, the venue and your own records. Admin only (checked in the middleware). */
export const GET: APIRoute = async ({ params }) => {
  const kind = params.kind ?? '';
  if (kind === 'guest-list') {
    return csvFile(await guestListSheet(), 'guest-list.csv');
  }
  const s = await summary();
  const household = new Map(s.households.map((h) => [h.id, h]));
  let rows: (string | number | null)[][];
  if (SLUGS.includes(kind)) {
    // One row for each person, shared-password groups included, so counting the yes rows gives the headcount.
    // A household writes one note of dietary or access needs for all its people, so it shows once, on its first yes row.
    // Repeated on every row, one child's allergy would read as an allergy for each of them.
    rows = [['last', 'first', 'household', 'adult_or_child', 'answer', 'household_dietary_or_access_needs (once per household)', 'person_id']];
    const byId = new Map(s.people.map((p) => [p.id, p]));
    // A guest someone brings sorts right after that person, named or not, so the list still reads by family. A
    // named guest's name is typed in one box and kept whole under first, with last empty, which would sort to the top.
    const named = s.people.filter((x) => s.isInvited(x, kind)).map((p) => {
      const host = p.plus_one_of ? byId.get(p.plus_one_of) : undefined;
      const by = host ?? p;
      const sort = [by.last, by.first, by.id, p.plus_one_of ? `1${p.first} ${p.last}` : '0'];
      return p.plus_one_of && !p.first && !p.last
        ? { p, sort, last: host?.last ?? '', first: `${host?.first ?? 'Someone'}’s guest (name not given yet)` }
        : { p, sort, last: p.last, first: p.first };
    });
    const noted = new Set<string>();
    const order = (a: string[], b: string[]) => a.reduce((n, x, i) => n || x.localeCompare(b[i]), 0);
    for (const { p, last, first } of named.sort((a, b) => order(a.sort, b.sort))) {
      const a = s.replies.get(`${p.id}:${kind}`);
      const h = household.get(p.household_id);
      const note = a === 1 && h?.access_note && !noted.has(p.household_id) ? h.access_note : '';
      if (note) noted.add(p.household_id);
      // A family listed by size that gives one number has places that are neither adults nor children.
      const age = !s.ageKnown(p, kind) ? '' : p.is_child ? 'child' : 'adult';
      rows.push([last, first, h?.name ?? '', age, a === 1 ? 'yes' : a === 0 ? 'no' : 'no answer', note, p.id]);
    }
    if (s.openSlug === kind) {
      for (const o of s.open.filter((x) => x.latest && s.forOpen(x))) {
        const group = [...Array(o.adults).fill('adult'), ...Array(o.children).fill('child')];
        // Someone on the guest list who also replied with the shared password would be counted twice.
        const from = o.onList ? `Shared password reply, same email or phone as ${o.onList} on the guest list, so check it isn't counted twice` : o.offList ? `Shared password reply, same email or phone as ${o.offList}, whom you removed` : 'Shared password reply, not on the guest list';
        // The guest typed their name in one box, so it goes whole under first, where a place card reads it as typed.
        // Splitting it at a space would guess wrong for names written family name first. The reply names only the
        // guest who sent it, so the others in the group are that guest's guests, and no two place cards read alike.
        if (!o.attending || !group.length) rows.push(['', o.name, from, '', o.attending ? 'yes' : 'no', '', '']);
        else group.forEach((who, i) => rows.push(['', i === 0 ? o.name : `${o.name}’s guest`, group.length > 1 ? `${from} (${i + 1} of ${group.length})` : from, who, 'yes', i === 0 ? o.access_note : '', '']));
      }
    }
  } else if (kind === 'open') {
    rows = [['name', 'coming', 'adults', 'children', 'dietary_or_access_needs', 'email', 'phone', 'note', `when ${zone}`, 'counted', 'same_contact_as_household']];
    for (const o of s.open) rows.push([o.name, o.attending ? 'yes' : 'no', o.adults, o.children, o.access_note, o.email, textPhone(o.phone), o.note, local(o.created_at), o.replacedBy ? `no, replaced by the newer reply from ${o.replacedBy.name} on ${local(o.replacedBy.created_at)}`
      : !s.forOpen(o) ? `no, sent for ${s.openElsewhere.find((x) => x.slug === o.event)?.title ?? o.event}, which doesn’t take shared-password replies now` : 'yes', o.onList ?? (o.offList ? `${o.offList} (removed)` : '')]);
  } else if (kind === 'households') {
    // reply is the word the Replies page shows, so a household that still has a question open isn't read as done.
    rows = [['household_id', 'household', 'group', 'email', 'phone', 'coming', 'reply', `link_opened ${zone}`, 'changed_by', `changed_at ${zone}`, 'dietary_or_access_needs', 'note']];
    const peopleOf = new Map<string, typeof s.people>();
    for (const p of s.people) peopleOf.set(p.household_id, [...(peopleOf.get(p.household_id) ?? []), p]);
    const status = householdStatuses(s);
    for (const h of s.households) rows.push([h.id, h.name, h.grouping, h.email, textPhone(h.phone), h.coming === 1 ? 'yes' : h.coming === 0 ? 'no' : '', status.get(h.id) ?? '', local(h.opened_at), answererName(h, peopleOf.get(h.id) ?? []), local(h.changed_at), h.access_note, h.note]);
  } else return new Response('Not found', { status: 404 });
  return csvFile(toCsv(rows), `${kind}.csv`);

};

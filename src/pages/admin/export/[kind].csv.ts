import type { APIRoute } from 'astro';
import { summary, toCsv } from '../../../lib/admin';
import { SLUGS } from '../../../lib/config';

/** CSV downloads for the caterer, the venue and your own records. Admin only (checked in the middleware). */
export const GET: APIRoute = async ({ params }) => {
  const kind = params.kind ?? '';
  const s = await summary();
  const household = new Map(s.households.map((h) => [h.id, h]));
  let rows: (string | number | null)[][];
  if (SLUGS.includes(kind)) {
    rows = [['last', 'first', 'household', 'adult_or_child', 'answer', 'accommodations']];
    for (const p of s.people.filter((x) => s.isInvited(x, kind)).sort((a, b) => a.last.localeCompare(b.last) || a.first.localeCompare(b.first))) {
      const a = s.replies.get(`${p.id}:${kind}`);
      const h = household.get(p.household_id);
      rows.push([p.last, p.first, h?.name ?? '', p.is_child ? 'child' : 'adult', a === 1 ? 'yes' : a === 0 ? 'no' : 'no answer', a === 1 ? h?.access_note ?? '' : '']);
    }
    if (s.publicSlugs.includes(kind)) for (const o of s.open.filter((x) => x.latest)) rows.push([o.name, '', 'Shared password reply', `${o.adults} adults, ${o.children} children`, o.attending ? 'yes' : 'no', o.access_note]);
  } else if (kind === 'open') {
    rows = [['name', 'coming', 'adults', 'children', 'accommodations', 'email', 'phone', 'note', 'when', 'counted']];
    for (const o of s.open) rows.push([o.name, o.attending ? 'yes' : 'no', o.adults, o.children, o.access_note, o.email, o.phone, o.note, o.created_at, o.latest ? 'yes' : 'no, a newer reply replaced it']);
  } else if (kind === 'households') {
    rows = [['household_id', 'household', 'group', 'email', 'phone', 'coming', 'link_opened', 'changed_by', 'changed_at', 'accommodations', 'note']];
    for (const h of s.households) rows.push([h.id, h.name, h.grouping, h.email, h.phone, h.coming === 1 ? 'yes' : h.coming === 0 ? 'no' : '', h.opened_at, h.changed_by, h.changed_at, h.access_note, h.note]);
  } else return new Response('Not found', { status: 404 });
  return new Response(toCsv(rows), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${kind}.csv"` } });
};

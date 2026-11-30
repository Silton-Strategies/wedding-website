import type { Household, Person } from './db';
import { site } from './config';
import { normName } from './sheet';

/** One event's answers from one household, as the Replies page shows them under its row. */
export interface EventAnswers { slug: string; title: string; text: string }

interface Answers {
  replies: Map<string, number>;
  isInvited: (person: Person, slug: string) => boolean;
  ageKnown: (person: Person, slug: string) => boolean;
}

const and = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const n = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

/**
 * Who in a household said yes or no to each event, so a host can see whether one person is coming to the
 * dinner without downloading a list. A first name is enough inside one household, unless two people there
 * share it. A family listed by size answers with numbers, so it shows how many are coming instead.
 */
export function householdAnswers(h: Pick<Household, 'headcount'>, people: Person[], s: Answers): EventAnswers[] {
  const listed = people.filter((p) => !p.plus_one_of);
  const byId = new Map(people.map((p) => [p.id, p]));
  const nameOf = (p: Person) => {
    if (p.plus_one_of) {
      const host = byId.get(p.plus_one_of);
      return [p.first, p.last].filter(Boolean).join(' ') || `${host?.first || 'Someone'}’s guest`;
    }
    const twin = listed.some((x) => x.id !== p.id && normName(x.first) === normName(p.first));
    return twin ? [p.first, p.last].filter(Boolean).join(' ') : p.first;
  };
  const out: EventAnswers[] = [];
  for (const { slug, title } of site.events) {
    const places = listed.filter((p) => s.isInvited(p, slug));
    if (!places.length) continue;
    const said = (p: Person) => s.replies.get(`${p.id}:${slug}`);
    if (h.headcount) {
      const yes = places.filter((p) => said(p) === 1);
      const open = places.filter((p) => said(p) === undefined).length;
      if (open === places.length) { out.push({ slug, title, text: 'No answer yet' }); continue; }
      const kids = yes.filter((p) => p.is_child).length;
      const split = yes.length > 0 && s.ageKnown(places[0], slug) ? ` (${n(yes.length - kids, 'adult')} and ${n(kids, 'child', 'children')})` : '';
      out.push({ slug, title, text: `${yes.length} of ${places.length} coming${split}${open ? `, ${open} still to answer` : ''}` });
      continue;
    }
    // A guest someone brings counts only where that person said yes, and is named only when coming.
    const guests = people.filter((p) => p.plus_one_of && s.isInvited(p, slug) && said(p) === 1);
    const coming = [...places.filter((p) => said(p) === 1), ...guests].map(nameOf);
    const notComing = places.filter((p) => said(p) === 0).map(nameOf);
    const waiting = places.filter((p) => said(p) === undefined).map(nameOf);
    const parts = [
      coming.length ? `Coming: ${and(coming)}.` : '',
      notComing.length ? `Not coming: ${and(notComing)}.` : '',
      waiting.length ? `No answer yet: ${and(waiting)}.` : '',
    ].filter(Boolean);
    out.push({ slug, title, text: parts.join(' ') });
  }
  return out;
}

/**
 * Households that haven't replied, the ones whose link was never opened first, since that link may not have
 * reached them. Then the ones who opened it and stopped, who are the easiest to nudge.
 */
export function chaseOrder<T extends { household: Pick<Household, 'opened_at'> }>(rows: T[]): T[] {
  return [...rows.filter((r) => !r.household.opened_at), ...rows.filter((r) => r.household.opened_at)];
}

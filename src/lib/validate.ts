/**
 * Checks event.config.ts and the page settings for the mistakes that would otherwise only show up
 * as a broken page after deploying. It imports nothing, so the build, `npm run check` and the
 * running site all use the same rules. Each problem is a sentence a non-programmer can act on.
 */
export const SLUG = /^[a-z0-9][a-z0-9-]{0,30}$/;
const KINDS = ['brit-mitzvah', 'wedding', 'other'];

const realDate = (d: unknown) => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
};
const realTime = (t: unknown) => typeof t === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(t);
const realZone = (z: unknown) => {
  if (typeof z !== 'string' || !z) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: z });
    return true;
  } catch {
    return false;
  }
};

// The config is read as plain data here, so this file never depends on the shape it is checking.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function validateConfig(c: any, themes: string[], pages: { slug: string; for?: unknown }[] = []): string[] {
  const out: string[] = [];
  const at = 'event.config.ts:';
  if (!c || typeof c !== 'object') return [`${at} the file should start with "export default {".`];
  if (!KINDS.includes(c.kind)) out.push(`${at} kind should be one of ${KINDS.join(', ')}, not "${c.kind}".`);
  for (const k of ['siteName', 'hosts', 'contact', 'placeLine']) if (!c[k]) out.push(`${at} ${k} is missing.`);
  if (!c.hero?.name) out.push(`${at} hero needs a name.`);
  if (!realZone(c.timeZone)) out.push(`${at} timeZone "${c.timeZone}" isn't a time zone. Use one like "America/New_York".`);
  if (!realDate(c.rsvpBy)) out.push(`${at} rsvpBy should be a real date like 2027-05-15.`);
  if (!themes.includes(c.theme)) out.push(`${at} there is no theme called "${c.theme}". Pick one of: ${themes.join(', ')}.`);
  if (!c.rsvp || typeof c.rsvp !== 'object') out.push(`${at} add an rsvp block, even an empty one: rsvp: {},`);
  const events = Array.isArray(c.events) ? c.events : [];
  if (!events.length) out.push(`${at} add at least one event to the events list.`);
  const seen = new Set<string>();
  for (const e of events) {
    const name = e?.slug ?? e?.title ?? 'an event';
    if (!SLUG.test(e?.slug ?? '')) out.push(`${at} the event slug "${e?.slug}" may only use lowercase letters, numbers and hyphens.`);
    if (seen.has(e?.slug)) out.push(`${at} two events use the slug "${e.slug}". Each needs its own.`);
    seen.add(e?.slug);
    if (!e?.title) out.push(`${at} the event "${name}" needs a title.`);
    if (!e?.place) out.push(`${at} the event "${name}" needs a place.`);
    if (!realDate(e?.date)) out.push(`${at} the date for "${name}" should be a real date like 2027-05-15.`);
    if (!realTime(e?.time)) out.push(`${at} the time for "${name}" should look like 18:30.`);
    if (e?.endTime !== undefined && !realTime(e.endTime)) out.push(`${at} the endTime for "${name}" should look like 21:00.`);
    if (e?.public && e?.privateAddress) out.push(`${at} "${name}" is both public and privateAddress. A private address can only go to invited households, so turn one of them off.`);
    if (c.rsvpBy && e?.date && realDate(c.rsvpBy) && realDate(e.date) && c.rsvpBy > e.date) out.push(`${at} rsvpBy is after the "${name}" event. Pick an earlier reply date.`);
  }
  const slugs = events.map((e: { slug?: string }) => e?.slug);
  for (const p of pages) {
    const list = typeof p.for === 'string' ? [p.for] : p.for;
    if (list === undefined) continue;
    if (!Array.isArray(list)) { out.push(`content/pages/${p.slug}.md: for: should be a list like [ceremony, reception].`); continue; }
    for (const s of list) if (!slugs.includes(s)) out.push(`content/pages/${p.slug}.md: for: names "${s}", which isn't an event slug. The events are: ${slugs.join(', ')}.`);
  }
  return out;
}

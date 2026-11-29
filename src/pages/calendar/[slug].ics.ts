import type { APIRoute } from 'astro';
import { visibleFor } from '../../lib/events';
import { site } from '../../lib/config';
import { eventSpan } from '../../lib/calendar';

const stamp = (d: Date) => `${d.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
// Any kind of line break (Windows, old Mac, Unicode) becomes \n, so a note can never start a new calendar line.
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[;,]/g, (m) => `\\${m}`).replace(/\r\n|[\r\n\u0085\u2028\u2029]/g, '\\n');

/** Calendar files keep each line to 75 bytes, carrying the rest onto lines that start with a space. */
function fold(line: string): string {
  const bytes = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (bytes.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
    }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/** Add-to-calendar file for one event, only for an event this visitor can see. */
export const GET: APIRoute = async ({ params, locals, url }) => {
  const { events } = await visibleFor(locals);
  const e = events.find((x) => x.slug === params.slug);
  if (!e) return new Response('Not found', { status: 404 });
  const { start, end } = eventSpan(e, site.timeZone);
  // A private address goes with a label like "At our home", which in a guest's own calendar reads as the
  // guest's home. So it keeps only the street lines, and has no location until the hosts type them.
  const location = (e.privateAddress ? e.address : [e.place, ...e.address]).filter(Boolean).join(', ');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${url.hostname}//EN`, 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${e.slug}-${e.date}@${url.hostname}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(`${site.siteName}: ${e.title}`)}`,
    ...(location ? [`LOCATION:${esc(location)}`] : []),
    ...(e.note ? [`DESCRIPTION:${esc(e.note)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
  return new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `inline; filename="${e.slug}.ics"` } });
};

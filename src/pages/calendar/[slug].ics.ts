import type { APIRoute } from 'astro';
import { visibleFor } from '../../lib/events';
import { site } from '../../lib/config';

/**
 * The UTC moment for a day and time on the event's own clock. Calendar apps handle UTC the same
 * way everywhere, while a named time zone without its full rules can show the wrong hour in Outlook.
 */
function toUtc(date: string, time: string, timeZone: string): Date {
  const [h, m] = time.split(':').map(Number);
  const guess = new Date(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);
  // Two passes settle the offset even on the day the clocks change.
  let t = guess.getTime();
  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(t)).map((p) => [p.type, p.value]));
    const shown = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    t += guess.getTime() - shown;
  }
  return new Date(t);
}

const stamp = (d: Date) => `${d.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[;,]/g, (m) => `\\${m}`).replace(/\r?\n/g, '\\n');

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
  const start = toUtc(e.date, e.time, site.timeZone);
  // With no end time the event lasts two hours. An end time before the start, like 01:00 after a
  // party, means the next morning.
  let end = e.endTime ? toUtc(e.date, e.endTime, site.timeZone) : new Date(start.getTime() + 2 * 3600_000);
  if (end <= start) end = new Date(end.getTime() + 86400_000);
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${url.hostname}//EN`, 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${e.slug}-${e.date}@${url.hostname}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(`${site.siteName}: ${e.title}`)}`,
    `LOCATION:${esc([e.place, ...e.address].join(', '))}`,
    ...(e.note ? [`DESCRIPTION:${esc(e.note)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
  return new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `inline; filename="${e.slug}.ics"` } });
};

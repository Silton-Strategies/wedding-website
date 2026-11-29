import { nextDay } from './validate';

/**
 * The UTC moment for a day and time on the event's own clock. Calendar apps handle UTC the same
 * way everywhere, while a named time zone without its full rules can show the wrong hour in Outlook.
 */
export function toUtc(date: string, time: string, timeZone: string): Date {
  const [h, m] = time.split(':').map(Number);
  const wall = new Date(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);
  return new Date(wallToUtc(wall.getTime(), timeZone));
}

/** How far the zone's clock is ahead of UTC at a moment, in milliseconds. */
function offsetAt(t: number, timeZone: string): number {
  const at = Math.floor(t / 1000) * 1000;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(at).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at;
}

/**
 * The UTC moment for a time on a zone's clock, given as milliseconds as if that clock were UTC. Every zone
 * gets the same answer on the nights the clocks change, the way calendar apps do it. A time in the hour
 * skipped when the clocks go forward moves on by the jump, so 02:30 reads 03:30, never 01:30. A time that
 * happens twice when the clocks go back is the first of the two.
 */
export function wallToUtc(wall: number, timeZone: string): number {
  // Clock changes are months apart, so the offsets a day either side are the ones on each side of any change.
  const before = offsetAt(wall - 86400_000, timeZone);
  const after = offsetAt(wall + 86400_000, timeZone);
  const fits = [wall - before, wall - after].filter((t) => t + offsetAt(t, timeZone) === wall);
  return fits.length ? Math.min(...fits) : wall - before;
}

/**
 * When an event starts and ends. With no end time it lasts two hours. An end time before the start,
 * like 01:00 after a party, means the next morning. That is found on the next day's own clock,
 * because the night the clocks change is 23 or 25 hours long.
 */
export function eventSpan(e: { date: string; time: string; endTime?: string }, timeZone: string): { start: Date; end: Date } {
  const start = toUtc(e.date, e.time, timeZone);
  if (!e.endTime) return { start, end: new Date(start.getTime() + 2 * 3600_000) };
  const end = toUtc(e.date, e.endTime, timeZone);
  return { start, end: end > start ? end : toUtc(nextDay(e.date), e.endTime, timeZone) };
}

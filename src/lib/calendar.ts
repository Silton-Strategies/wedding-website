import { nextDay } from './validate';

/**
 * The UTC moment for a day and time on the event's own clock. Calendar apps handle UTC the same
 * way everywhere, while a named time zone without its full rules can show the wrong hour in Outlook.
 */
export function toUtc(date: string, time: string, timeZone: string): Date {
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

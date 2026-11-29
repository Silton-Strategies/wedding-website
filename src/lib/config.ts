/**
 * The shape of event.config.ts, and the small helpers every page uses to read it.
 * People edit event.config.ts. This file only explains what each setting means and turns
 * plain dates like "2027-05-15" into the words a guest reads.
 */
import config from '../../event.config';
import { SLUG } from './validate';

export interface EventItem {
  /** A short id with lowercase letters, numbers and hyphens, like "ceremony" or "welcome-dinner". It becomes a column in the guest list sheet. */
  slug: string;
  title: string;
  /** A small line above the title, like "The celebration continues". */
  label?: string;
  /** The day, as YYYY-MM-DD. */
  date: string;
  /** The start time on a 24-hour clock, like "18:30". */
  time: string;
  /** An end time on a 24-hour clock, shown on the event card and used in calendar files. */
  endTime?: string;
  place: string;
  /** Street address lines. Leave empty when `privateAddress` is on. */
  address?: string[];
  /** One or two sentences under the address. */
  note?: string;
  /**
   * On: anyone with the shared guest password sees this event and can reply for it.
   * Off: only households invited to it on the guest list see it.
   */
  public?: boolean;
  /**
   * On: the address is typed on the admin Settings page instead of in this file, and only
   * households invited to this event ever see it. Good for a dinner at someone's home.
   */
  privateAddress?: boolean;
  /** Links to the place on a map. Leave out to build a map search from the address, or set to false for no map links. */
  maps?: { google?: string; apple?: string } | false;
  /** Add a "Join online" link from the LIVESTREAM_LINK setting to this event. */
  livestream?: boolean;
}

export interface EventConfig {
  /** Which kind of site this is. It picks a few words, like "bar mitzvah" or "wedding". */
  kind: 'brit-mitzvah' | 'wedding' | 'other';
  /** The name of the site, in the header, the browser tab and link previews. */
  siteName: string;
  /** The site name split over two lines on the sign-in page, like ["Avery’s", "Bat Mitzvah"]. */
  siteNameLines?: [string, string];
  /** The big hero on the home page: a line before the name, the name, and a line after. */
  hero: { before: string; name: string; after: string };
  /** Who is hosting, as you'd sign a note. Used in "Only ___ see your answers." */
  hosts: string;
  /** Who guests should contact if something is wrong, like "Dana or Chris". */
  contact: string;
  /** The city or town under the date. */
  placeLine: string;
  /** The time zone of the events, from the list at https://en.wikipedia.org/wiki/List_of_tz_database_time_zones */
  timeZone: string;
  /** The last day to reply, as YYYY-MM-DD. */
  rsvpBy: string;
  events: EventItem[];
  rsvp: {
    /** The label of the open note box at the end of the form. Leave empty to drop the box. */
    noteLabel?: string;
    /** Ask how many children are coming on the shared-password form. */
    askChildren?: boolean;
    /** The intro on the shared-password reply form. */
    openIntro?: string;
  };
  /** Pick a look from src/themes. */
  theme: string;
  /** The language most of the site is written in, as a code like "en" or "es". Screen readers use it to pick a voice. */
  lang?: string;
  /** The small welcome line on the sign-in page, like "Welcome". */
  doorLabel?: string;
  /** The words on the home page's link to your guide page, if you have one. */
  guide?: { page: string; label: string; title: string; text: string; button: string };
}

// The build checks this file with src/lib/validate.ts before anything ships, so here it is only read.
// Events are kept in date and time order, whatever order they are typed in.
const pad = (t: string) => t.padStart(5, '0');
export const site = { ...(config as EventConfig), rsvp: (config as EventConfig).rsvp ?? {} } as EventConfig;
site.events = [...site.events].sort((a, b) => a.date.localeCompare(b.date) || pad(a.time).localeCompare(pad(b.time)));

/** A short id like "ceremony". Kept to letters, numbers and hyphens so it can be a sheet column and a web address. */
export { SLUG };

export const SLUGS = site.events.map((e) => e.slug);
export const eventBySlug = (slug: string) => site.events.find((e) => e.slug === slug);
export const publicEvents = site.events.filter((e) => e.public);

// Dates are built at noon UTC, so the weekday is right in every time zone.
const at = (date: string) => new Date(`${date}T12:00:00Z`);
const fmt = (date: string, o: Intl.DateTimeFormatOptions) => at(date).toLocaleDateString('en-US', { ...o, timeZone: 'UTC' });

export const weekday = (date: string) => fmt(date, { weekday: 'long' });
export const longDate = (date: string) => fmt(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
export const mediumDate = (date: string) => fmt(date, { month: 'long', day: 'numeric', year: 'numeric' });
export const shortDate = (date: string) => fmt(date, { month: 'long', day: 'numeric' });

export function clock(time: string): string {
  const [h, m] = time.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${suffix}`;
}

export const rsvpBy = { long: mediumDate(site.rsvpBy), short: shortDate(site.rsvpBy) };

/** The headline date: one day, or the first and last day of a weekend. */
export function dateSpan(list = site.events): string {
  const days = [...new Set(list.map((e) => e.date))].sort();
  if (!days.length) return '';
  if (days.length === 1) return longDate(days[0]);
  const [a, b] = [days[0], days[days.length - 1]];
  const year = fmt(b, { year: 'numeric' });
  if (a.slice(0, 4) !== b.slice(0, 4)) return `${mediumDate(a)} to ${mediumDate(b)}`;
  // Built by hand, because asking for a day and a year without a month gives odd text like "2027 (day: 15)".
  return a.slice(0, 7) === b.slice(0, 7)
    ? `${shortDate(a)} to ${fmt(b, { day: 'numeric' })}, ${year}`
    : `${shortDate(a)} to ${shortDate(b)}, ${year}`;
}

/**
 * Guests stay signed in until two weeks after the last event, so nobody is locked out on the day
 * and the site quietly closes itself afterwards.
 */
export const GUEST_UNTIL = (() => {
  const last = [...site.events.map((e) => e.date)].sort().pop() ?? site.rsvpBy;
  return at(last).getTime() + 14 * 86400_000;
})();

/** Plain words for the event kind, used in a few sentences. */
export const words = {
  'brit-mitzvah': { celebration: 'celebration' },
  wedding: { celebration: 'wedding' },
  other: { celebration: 'celebration' },
}[site.kind];

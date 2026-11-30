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
  /** A small line above the title, like "Friday night". */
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
   * On: anyone with the shared guest password sees this event.
   * Off: only households invited to it on the guest list see it.
   */
  public?: boolean;
  /**
   * On: someone who signed in with the shared password can also reply for this event, without a
   * personal link. Nobody checks who sent those replies, so the admin page keeps them apart from
   * the guest list totals. Good for a service the whole community is welcome at. One event at most,
   * and it has to be public too.
   */
  openRsvp?: boolean;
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

/** A name in another script. Screen readers need lang to read it in the right voice. */
export interface OtherName {
  text: string;
  /** The language tag, like 'ko' for Korean, 'zh-Hant' for Chinese in traditional characters, 'ar' for Arabic or 'hi' for Hindi. */
  lang: string;
  /** 'rtl' for a language written right to left, like Arabic, Farsi, Urdu or Yiddish. Leave out to let the browser tell. */
  dir?: 'ltr' | 'rtl';
}

export interface EventConfig {
  /** Marks the kit's sample settings. A deploy stops while it's here, so delete it once these settings are your own. */
  sample?: boolean;
  /**
   * Which kit this site started from, or 'other' for an event that isn't a celebration, like a memorial or an
   * unveiling. 'other' thanks a shared-password reply with neutral words instead of "celebrate". Nothing else
   * a guest sees changes with it, so for such an event set doorTitle and rewrite the hero's lines too.
   */
  kind: 'brit-mitzvah' | 'wedding' | 'other';
  /** The name of the site, in the header and the browser tab once someone is signed in. */
  siteName: string;
  /** The big words on the sign-in page, which anyone with the address can see. Leave out for "You’re invited". */
  doorTitle?: string;
  /**
   * On: the sign-in page shows siteNameLines instead of doorTitle. Anyone who has the address, or
   * sees a link to it, can then read the name, so it is off unless you choose it.
   */
  showNameOnDoor?: boolean;
  /** The site name split over two lines for the sign-in page when showNameOnDoor is on, like ["Avery’s", "Bat Mitzvah"] or ["Jamie", "& Morgan"]. */
  siteNameLines?: [string, string];
  /**
   * The big hero on the home page: a line before the name, the name, and a line after. hebrewName is
   * optional, a Hebrew name shown under the name in a Hebrew font, read right to left. otherName is
   * optional too, a name in any script shown under that, like { text: '하늘', lang: 'ko' }.
   */
  hero: { before: string; name: string; hebrewName?: string; otherName?: OtherName; after: string };
  /** Who is hosting, as you'd sign a note. The RSVP form says "Your answers go to ___." */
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
    /** Who counts as a child, like "Under 13", shown under the Children count on the shared-password form. */
    childrenHint?: string;
    /** The intro on the shared-password reply form. */
    openIntro?: string;
  };
  /** Pick a look from src/themes. */
  theme: string;
  /**
   * The language screen readers use for the whole page, as a code like "en". Leave it as "en". The
   * site's own buttons, form questions, dates and times are always in US English, and the layout
   * always runs left to right, so another code here makes screen readers read those English words
   * in the wrong voice. Mark each phrase you write in another language on its own instead (guide 5).
   */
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
/** The one event the shared password form takes replies for, if any. */
export const openRsvpEvent = site.events.find((e) => e.public && e.openRsvp);

// Dates are built at noon UTC, so the weekday is right in every time zone.
const at = (date: string) => new Date(`${date}T12:00:00Z`);
const fmt = (date: string, o: Intl.DateTimeFormatOptions) => at(date).toLocaleDateString('en-US', { ...o, timeZone: 'UTC' });

export const weekday = (date: string) => fmt(date, { weekday: 'long' });
export const longDate = (date: string) => fmt(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
export const mediumDate = (date: string) => fmt(date, { month: 'long', day: 'numeric', year: 'numeric' });
export const shortDate = (date: string) => fmt(date, { month: 'long', day: 'numeric' });

// 12:00 AM and 12:00 PM are easy to mix up, so those two times are written out.
export function clock(time: string): string {
  const [h, m] = time.split(':').map(Number);
  if (m === 0 && h === 0) return 'midnight';
  if (m === 0 && h === 12) return 'noon';
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${suffix}`;
}

/**
 * An event's start time. A start at 00:00 is the very start of its day, not the night before it, so it is
 * shown as "12:00 AM (the start of Saturday)". "Midnight" there reads like the end of the evening before, and
 * would hide an after-party given the wedding's own date when it meant the night after it.
 */
const startOfDay = (time: string) => /^0?0:00$/.test(time.trim());
export const startTime = (time: string) => (startOfDay(time) ? '12:00 AM' : clock(time));
export const startOfDayNote = (date: string, time: string) => (startOfDay(time) ? ` (the start of ${weekday(date)})` : '');
export const startClock = (date: string, time: string) => `${startTime(time)}${startOfDayNote(date, time)}`;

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
 * Guests stay signed in until two weeks after the last event, so nobody is locked out on the day.
 * The site stays open after that: a guest who signs in again with the password or a personal link
 * gets a fresh sign-in that lasts two more days.
 */
export const GUEST_UNTIL = (() => {
  const last = [...site.events.map((e) => e.date)].sort().pop() ?? site.rsvpBy;
  return at(last).getTime() + 14 * 86400_000;
})();

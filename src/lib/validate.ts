/**
 * Checks event.config.ts and the page settings for the mistakes that would otherwise only show up
 * as a broken page after deploying. It imports nothing, so the build, `npm run check` and the
 * running site all use the same rules. Each problem is a sentence a non-programmer can act on.
 */
export const SLUG = /^[a-z0-9][a-z0-9-]{0,30}$/;
/** The most characters SLUG allows, named in the messages so a host knows how short to go. */
export const SLUG_MAX = 31;
const KINDS = ['brit-mitzvah', 'wedding', 'other'];

/** These addresses are already pages of the site, so a Markdown page can't take them. */
export const RESERVED_PAGES = ['rsvp', 'admin', 'sign-in', 'sign-out', 'invitation', 'lost-link', 'photos', 'calendar', '404', '500', 'index'];

/** A name that would pass, made from the one a host typed, like things-to-do for "Things To Do". */
const suggestName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, SLUG_MAX).replace(/-+$/, '') || 'our-page';

/**
 * What's wrong with a page's file name (without .md), or undefined when it can be a page. The build checks
 * this, and the running site checks it again, so a page that slipped past never shows under a broken address.
 */
export function pageNameProblem(slug: string): string | undefined {
  const file = `content/pages/${slug}.md`;
  if (!SLUG.test(slug)) {
    if (/^[a-z0-9][a-z0-9-]*$/.test(slug)) return `${file}: the file name is ${slug.length} characters before .md, and a page's file name can be up to ${SLUG_MAX}. Rename it to something shorter, like ${suggestName(slug)}.md.`;
    return `${file}: a page's file name may only use lowercase letters, numbers and hyphens, start with a letter or number, and be up to ${SLUG_MAX} characters before .md. Rename it, like ${suggestName(slug)}.md.`;
  }
  if (RESERVED_PAGES.includes(slug)) return `${file}: "${slug}" is already a page of the site, so a page file can't use that name. Rename it, like our-${slug}.md.`;
  return undefined;
}

/** The message for a page with no title, which would otherwise show every signed-in guest an error page. */
export const missingTitle = (slug: string) => `content/pages/${slug}.md needs a title: line at the top, in the settings between the two --- lines, like title: Travel. It's the page's heading.`;

/**
 * The settings block at the top of a Markdown page, read the way Astro reads it: a byte order mark, which
 * Windows Notepad may save at the start, or blank lines before the first --- still count.
 */
export function pageSettings(text: string): string | undefined {
  return /^﻿?(?:\s*\n)?---[ \t]*\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1];
}

/**
 * The page's title from its settings, as text, or '' when there is none. Astro reads a title with nothing
 * after it as empty, and the page can't be shown without one.
 */
export function readPageTitle(head: string): string {
  const lines = head.split(/\r?\n/);
  const i = lines.findIndex((l) => /^title[ \t]*:/.test(l));
  if (i === -1) return '';
  const raw = dropComment(lines[i].replace(/^title[ \t]*:/, '')).trim();
  // A YAML block, like "title: >" with the words on the indented lines under it.
  if (/^[|>][+-]?$/.test(raw)) return lines.slice(i + 1).find((l) => /^[ \t]+\S/.test(l))?.trim() ?? '';
  return raw.replace(/^(['"])(.*)\1$/, '$2').trim();
}

/**
 * Settings whose value has a colon followed by a space, like title: Q&A: the basics, which the page's settings
 * can't read without quotes, so the build would fail later with an error about "nested mappings". Values that
 * start with a quote, a bracket or a block marker are written another way and left alone.
 */
export function unquotedColonProblems(slug: string, head: string): string[] {
  const out: string[] = [];
  for (const line of head.split(/\r?\n/)) {
    const m = /^([^\s#:-][^:]*?)[ \t]*:[ \t]+(.*)$/.exec(line);
    if (!m) continue;
    const value = dropComment(m[2]).trim();
    if (!value || /^['"[{|>]/.test(value) || !/:(\s|$)/.test(value)) continue;
    // Double quotes, unless the words hold one. Inside single quotes an apostrophe is written twice.
    const quoted = value.includes('"') ? `'${value.replace(/'/g, "''")}'` : `"${value}"`;
    out.push(`content/pages/${slug}.md: the ${m[1]}: setting has a colon followed by a space in its words (${value}), which the page's settings can't read. Wrap the words in quotes, like ${m[1]}: ${quoted}.`);
  }
  return out;
}

/**
 * The message for a switch that isn't a plain true or false. Words in quote marks, even 'false' or 'no',
 * count as on, so a switch written that way would quietly show what the hosts meant to hide. `typed` is the
 * value the way the host wrote it.
 */
export const switchMessage = (where: string, key: string, typed: string) =>
  `${where} ${key} should be true or false with no quote marks, not ${typed}. Written that way, it counts as on.`;

/** A config value written back the way a host would have typed it in event.config.ts. */
const typedValue = (v: unknown) => (typeof v === 'string' ? `'${v}'` : v && typeof v === 'object' ? JSON.stringify(v) : String(v));

/**
 * Page settings that are switches, like livestream:, whose value isn't a plain true or false. In a page's
 * settings, livestream: 'false' or livestream: no is read as words, which count as on.
 */
export function pageSwitchProblems(slug: string, head: string): string[] {
  const out: string[] = [];
  for (const line of head.split(/\r?\n/)) {
    const m = /^(livestream)[ \t]*:([^\n]*)$/.exec(line);
    if (!m) continue;
    const value = dropComment(m[2]).trim();
    // The ways the page's settings write on, off or nothing at all.
    if (/^(true|false|True|False|TRUE|FALSE|null|Null|NULL|~)?$/.test(value)) continue;
    out.push(switchMessage(`content/pages/${slug}.md:`, `${m[1]}:`, value));
  }
  return out;
}

/**
 * An order: setting that isn't a plain number, like order: first or order: '2'. The menu sorts by it, so
 * words would leave the pages in no set order, with nothing saying why.
 */
export function pageOrderProblems(slug: string, head: string): string[] {
  const out: string[] = [];
  for (const line of head.split(/\r?\n/)) {
    const m = /^order[ \t]*:([^\n]*)$/.exec(line);
    if (!m) continue;
    const value = dropComment(m[1]).trim();
    if (!value || /^-?\d+(\.\d+)?$/.test(value)) continue;
    out.push(`content/pages/${slug}.md: order: should be a plain number with no quote marks, like order: 2, not ${value}. Lower numbers come first in the menu.`);
  }
  return out;
}

/**
 * A setting in single quotes with an apostrophe inside, like title: 'Rae's travel tips'. The apostrophe ends the
 * words early, so the page's settings can't be read, and the reader's own error doesn't say why. Inside single
 * quotes an apostrophe written twice, as in 'Rae''s', is read as one.
 */
export function pageApostropheProblems(slug: string, head: string): string[] {
  const out: string[] = [];
  for (const line of head.split(/\r?\n/)) {
    const m = /^([^\s#:-][^:]*?)[ \t]*:[ \t]+('.*?)[ \t]*$/.exec(line);
    if (!m) continue;
    const closed = /^'(?:[^']|'')*'(?!')/.exec(m[2]);
    if (!closed) continue;
    // The apostrophe sits inside a word, as in Rae's, or after one, as in 'Kids' corner', with the real closing
    // quote later on. Words with no closing quote on this line may go on to the next one.
    const rest = m[2].slice(closed[0].length);
    if (!/^[\p{L}\p{N}]/u.test(rest) && !(rest.endsWith("'") && !/^\s*,/.test(rest))) continue;
    const words = m[2].endsWith("'") ? m[2].slice(1, -1) : m[2].slice(1);
    const fixed = words.includes('"') ? `'${words.replace(/'/g, '’')}'` : `"${words}"`;
    out.push(`content/pages/${slug}.md: the ${m[1]}: setting has an apostrophe inside words that start and end with a single quote (${m[2]}), so the apostrophe ends the words early and the page's settings can't be read. Put the words in double quotes, like ${m[1]}: ${fixed}, or type a curly apostrophe (’) instead.`);
  }
  return out;
}

/** Every typing mistake in a page's settings that the check before the build stops on. */
export const pageSettingProblems = (slug: string, head: string) => [...unquotedColonProblems(slug, head), ...pageApostropheProblems(slug, head), ...pageSwitchProblems(slug, head), ...pageOrderProblems(slug, head)];

/**
 * Names an event slug can't take. Each event becomes a guest list column (its hyphens turned into
 * underscores), so a slug that matches one of the sheet's own columns in src/lib/admin.ts would be read
 * as that column instead. The admin's CSV downloads also use the names households, open and guest-list,
 * kept here with an underscore because a slug is checked with its hyphens turned into underscores.
 */
export const RESERVED_SLUGS = [
  'household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child',
  'plus_ones_allowed', 'family_size', 'children', 'email', 'phone', 'group', 'status',
  'side', 'nicknames', 'out_of_town', 'notes', 'demo_reply', 'demo_link',
  'households', 'open', 'guest_list',
];

const unquote = (s: string) => s.trim().replace(/^['"]|['"]$/g, '');
const dropComment = (s: string) => s.replace(/[ \t]+#.*$/, '');
/**
 * Reads the for: setting from the settings block at the top of a Markdown page. It may be one word,
 * a list in brackets, or one "- slug" line per event under it, the two ways YAML writes a list.
 * Only spaces and tabs count after "for:", so an empty value never borrows the next line.
 */
export function readPageFor(head: string): string | string[] | undefined {
  const lines = head.split(/\r?\n/);
  const i = lines.findIndex((l) => /^for[ \t]*:/.test(l));
  if (i === -1) return undefined;
  const raw = dropComment(lines[i].replace(/^for[ \t]*:/, '')).trim();
  if (raw.startsWith('[')) return raw.replace(/^\[|\]$/g, '').split(',').map(unquote).filter(Boolean);
  if (raw) return unquote(raw);
  const items: string[] = [];
  for (const l of lines.slice(i + 1)) {
    const m = /^[ \t]*-[ \t]+(.*)$/.exec(l);
    if (m) items.push(unquote(dropComment(m[1])));
    else if (l.trim() && !l.trim().startsWith('#')) break;
  }
  return items;
}

/**
 * The settings a page may have at its top. src/lib/pages.ts explains each one, except `sample`, which marks
 * one of the kit's sample pages until the hosts make it their own (scripts/sample-check.mjs).
 */
export const PAGE_KEYS = ['title', 'label', 'menu', 'order', 'for', 'livestream', 'sample'];

/** The names of the settings at the top of a Markdown page, leaving out list items and comments. */
export function readPageKeys(head: string): string[] {
  return head.split(/\r?\n/).map((l) => /^([^\s#:-][^:]*?)[ \t]*:/.exec(l)?.[1]).filter((k): k is string => !!k);
}

/** How many single-letter changes, or swaps of two letters side by side, turn one word into another. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Runs over text outside quoted strings only, so a "//" inside a web address is left alone. */
function outsideStrings(text: string, step: (text: string, i: number) => { skip: number; put: string } | null): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === '\\') out += text[++i] ?? '';
      else if (ch === '"') inString = false;
      continue;
    }
    const r = ch === '"' ? null : step(text, i);
    if (r) {
      out += r.put;
      i += r.skip - 1;
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }
  return out;
}

/**
 * Reads wrangler.jsonc the way Wrangler does: comments and trailing commas are allowed, so a line
 * someone commented out never counts as set.
 */
export function parseJsonc(text: string): unknown {
  // Windows Notepad may save a byte order mark at the start, which Wrangler skips and JSON.parse refuses.
  const noComments = outsideStrings(text.replace(/^\uFEFF/, ''), (t, i) => {
    if (t.startsWith('//', i)) {
      const end = t.indexOf('\n', i);
      return { skip: (end === -1 ? t.length : end) - i, put: '' };
    }
    if (t.startsWith('/*', i)) {
      const end = t.indexOf('*/', i + 2);
      return { skip: (end === -1 ? t.length : end + 2) - i, put: ' ' };
    }
    return null;
  });
  // JSON refuses a comma just before a closing bracket, which JSONC allows.
  const noTrailing = outsideStrings(noComments, (t, i) => (t[i] === ',' && /^\s*[}\]]/.test(t.slice(i + 1)) ? { skip: 1, put: '' } : null));
  return JSON.parse(noTrailing);
}

const realDate = (d: unknown) => {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  // A month 13 or a February 30 makes an invalid date, which can't be printed, so check before comparing.
  const date = new Date(`${d}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === d;
};

/**
 * Whether a local time happens at all on that day. When clocks spring forward, 2:30 AM doesn't
 * exist, and a calendar app would quietly move the event by an hour.
 */
export function localTimeExists(date: string, time: string, zone: string): boolean {
  const [h, m] = time.split(':').map(Number);
  const guess = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10), h, m);
  const parts = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(t).reduce((o, x) => ({ ...o, [x.type]: x.value }), {} as Record<string, string>);
  // Try every offset a real zone uses, from 14 hours behind to 14 hours ahead.
  for (let off = -14 * 60; off <= 14 * 60; off += 15) {
    const p = parts(guess - off * 60_000);
    if (`${p.year}-${p.month}-${p.day}` === date && `${p.hour}:${p.minute}` === time.padStart(5, '0')) return true;
  }
  return false;
}
/** The day after a YYYY-MM-DD date, as YYYY-MM-DD. */
export const nextDay = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);
const realTime = (t: unknown) => typeof t === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(t);
/** For a time typed on the 12-hour clock, like '6:30 PM', the same time on the 24-hour clock, said plainly. */
const clockHint = (t: unknown) => {
  const m = typeof t === 'string' ? /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?\s*m\.?\s*$/i.exec(t) : null;
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12 || Number(m[2] ?? 0) > 59) return '';
  const hour = (Number(m[1]) % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  return ` Use the 24-hour clock: ${(t as string).trim()} is ${String(hour).padStart(2, '0')}:${m[2] ?? '00'}.`;
};
const realZone = (z: unknown) => {
  if (typeof z !== 'string' || !z) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: z });
    return true;
  } catch {
    return false;
  }
};
/** The city zone a host most likely meant by a short name, which Intl may read as another place's zone. */
const ZONE_MEANT: Record<string, string> = {
  EST: 'America/New_York', EDT: 'America/New_York', CST: 'America/Chicago', CDT: 'America/Chicago',
  MST: 'America/Denver', MDT: 'America/Denver', PST: 'America/Los_Angeles', PDT: 'America/Los_Angeles',
  AKST: 'America/Anchorage', AKDT: 'America/Anchorage', HST: 'Pacific/Honolulu', GMT: 'Europe/London', BST: 'Europe/London',
};
/**
 * What's wrong with a time zone that Intl takes but that isn't a place's own zone, or undefined when it is one.
 * An abbreviation like EST, or an offset like UTC or Etc/GMT+5, stays on the same hours all year, so where
 * the clocks change, every time in guests' calendars would be an hour off for part of the year. The site shows
 * the times as typed, so nothing else would show the mistake. A place's zone is an area and a city.
 */
function zoneNameProblem(z: string): string | undefined {
  if (z.includes('/') && !/^etc\//i.test(z)) return undefined;
  let named: string | undefined;
  try {
    named = new Intl.DateTimeFormat('en-US', { timeZone: z }).resolvedOptions().timeZone;
  } catch {
    // Only zones Intl takes come here.
  }
  // Intl may read EST as Panama's zone, which has no daylight saving, so a known short name comes first.
  const suggest = ZONE_MEANT[z.toUpperCase()] ?? (named?.includes('/') && !/^etc\//i.test(named) ? named : 'America/New_York');
  const what = /^etc\//i.test(z) || /^(utc|gmt|uct|zulu|universal|greenwich)$/i.test(z) || /^[+-]\d/.test(z) ? 'a fixed offset' : 'a short or old name';
  return `timeZone "${z}" is ${what}, not the name of a place's time zone. A name like EST or UTC stays on the same hours all year, so where the clocks change for summer, guests' calendars would show the event's times an hour off. Use one like "${suggest}", named for a city in the event's own time zone.`;
}
// A two- or three-letter language, then any script or region parts, like ko, zh-Hant or pa-Guru-IN. A word like
// "korean" is shaped like a tag, but no browser or screen reader knows it.
// Language names a host may type where the tag goes, with the tag that stands for each.
const LANGUAGE_TAGS: Record<string, [string, string]> = Object.fromEntries(([
  ['am', 'Amharic'], ['ar', 'Arabic'], ['hy', 'Armenian'], ['bn', 'Bengali'], ['zh', 'Chinese'], ['el', 'Greek'], ['gu', 'Gujarati'],
  ['he', 'Hebrew'], ['hi', 'Hindi'], ['ja', 'Japanese'], ['kn', 'Kannada'], ['ka', 'Georgian'], ['ko', 'Korean'], ['ml', 'Malayalam'],
  ['mr', 'Marathi'], ['ne', 'Nepali'], ['fa', 'Persian'], ['pa', 'Punjabi'], ['ru', 'Russian'], ['ta', 'Tamil'], ['te', 'Telugu'],
  ['th', 'Thai'], ['tl', 'Tagalog'], ['uk', 'Ukrainian'], ['ur', 'Urdu'], ['vi', 'Vietnamese'], ['yi', 'Yiddish'],
] as [string, string][]).map(([tag, name]) => [name.toLowerCase(), [tag, name]]));
const langTag = (t: unknown) => {
  if (typeof t !== 'string' || !/^[a-z]{2,3}(-[a-z0-9]{1,8})*$/i.test(t)) return false;
  try {
    Intl.getCanonicalLocales(t);
    return true;
  } catch {
    return false;
  }
};

// The config is read as plain data here, so this file never depends on the shape it is checking.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
// A page's title is checked only when the caller read it, as the build does.
export function validateConfig(c: any, themes: string[], pages?: { slug: string; for?: unknown; keys?: string[]; title?: string }[]): string[] {
  const out: string[] = [];
  const at = 'event.config.ts:';
  if (!c || typeof c !== 'object') return [`${at} the file should start with "export default {".`];
  if (!KINDS.includes(c.kind)) out.push(`${at} kind should be one of ${KINDS.join(', ')}, not "${c.kind}".`);
  for (const k of ['siteName', 'hosts', 'contact', 'placeLine']) if (!c[k]) out.push(`${at} ${k} is missing.`);
  if (!c.hero?.name) out.push(`${at} hero needs a name.`);
  if (c.hero?.hebrewName !== undefined && (typeof c.hero.hebrewName !== 'string' || !/[\u0590-\u05FF]/.test(c.hero.hebrewName))) out.push(`${at} hero.hebrewName should be the name in Hebrew letters, or left out.`);
  const other = c.hero?.otherName;
  if (other !== undefined) {
    if (!other || typeof other !== 'object' || typeof other.text !== 'string' || !other.text.trim()) out.push(`${at} hero.otherName should look like otherName: { text: '하늘', lang: 'ko' }, with the name as text, or be left out.`);
    // Without a real language tag, a screen reader reads the name in the page's language, which comes out as nonsense.
    else if (other.lang === undefined || other.lang === '') out.push(`${at} hero.otherName needs lang, the name's language tag, like 'ko' for Korean, 'zh-Hant' for Chinese, 'ar' for Arabic or 'hi' for Hindi.`);
    else if (!langTag(other.lang)) {
      const named = LANGUAGE_TAGS[String(other.lang).trim().toLowerCase()];
      out.push(`${at} hero.otherName's lang ('${other.lang}') isn't a language tag. Use the short tag for the language, like ${named ? `'${named[0]}' for ${named[1]}` : "'ko' for Korean, 'zh-Hant' for Chinese, 'ar' for Arabic or 'hi' for Hindi"}.`);
    }
    if (other && typeof other === 'object' && other.dir !== undefined && other.dir !== 'ltr' && other.dir !== 'rtl') out.push(`${at} hero.otherName's dir should be 'rtl' for a language written right to left, 'ltr', or left out.`);
  }
  if (!realZone(c.timeZone)) out.push(`${at} timeZone "${c.timeZone}" isn't a time zone. Use one like "America/New_York".`);
  else if (zoneNameProblem(c.timeZone)) out.push(`${at} ${zoneNameProblem(c.timeZone)}`);
  if (!realDate(c.rsvpBy)) out.push(`${at} rsvpBy should be a real date like 2027-05-15.`);
  if (!themes.includes(c.theme)) out.push(`${at} there is no theme called "${c.theme}". Pick one of: ${themes.join(', ')}.`);
  if (!c.rsvp || typeof c.rsvp !== 'object') out.push(`${at} add an rsvp block, even an empty one: rsvp: {},`);
  // The file tells hosts to change the words between the quotes, so 'false' is an easy slip, and it counts as on.
  const notSwitch = (v: unknown) => v !== undefined && typeof v !== 'boolean';
  if (notSwitch(c.showNameOnDoor)) out.push(switchMessage(at, 'showNameOnDoor', typedValue(c.showNameOnDoor)));
  if (c.rsvp && typeof c.rsvp === 'object' && notSwitch(c.rsvp.askChildren)) out.push(switchMessage(at, 'askChildren in rsvp', typedValue(c.rsvp.askChildren)));
  const events = Array.isArray(c.events) ? c.events : [];
  if (!events.length) out.push(`${at} add at least one event to the events list.`);
  const seen = new Set<string>();
  for (const e of events) {
    const name = e?.slug ?? e?.title ?? 'an event';
    if (!SLUG.test(e?.slug ?? '')) {
      const slug = String(e?.slug ?? '');
      if (/^[a-z0-9][a-z0-9-]*$/.test(slug)) out.push(`${at} the event slug "${slug}" is ${slug.length} characters, and a slug can be up to ${SLUG_MAX}. Pick a shorter one.`);
      else out.push(`${at} the event slug "${e?.slug}" may only use lowercase letters, numbers and hyphens, start with a letter or number, and be up to ${SLUG_MAX} characters.`);
    }
    else if (RESERVED_SLUGS.includes(e.slug.replace(/-/g, '_'))) out.push(`${at} the event slug "${e.slug}" is already used by the guest list sheet or the admin downloads. Pick another, like "${e.slug}-event".`);
    if (seen.has(e?.slug)) out.push(`${at} two events use the slug "${e.slug}". Each needs its own.`);
    seen.add(e?.slug);
    if (!e?.title) out.push(`${at} the event "${name}" needs a title.`);
    if (!e?.place) out.push(`${at} the event "${name}" needs a place.`);
    if (!realDate(e?.date)) out.push(`${at} the date for "${name}" should be a real date like 2027-05-15.`);
    if (!realTime(e?.time)) out.push(`${at} the time for "${name}" should look like 18:30.${clockHint(e?.time)}`);
    if (e?.endTime !== undefined && !realTime(e.endTime)) out.push(`${at} the endTime for "${name}" should look like 21:00.${clockHint(e.endTime)}`);
    // An end at the start time is read as the next day's (src/lib/calendar.ts), so a guest's calendar would hold the event for 24 hours.
    else if (realTime(e?.time) && realTime(e?.endTime) && e.endTime.padStart(5, '0') === e.time.padStart(5, '0')) out.push(`${at} the endTime for "${name}" is the same as its time, ${e.time}, so guests' calendars would show it lasting a whole day. Put in the time it ends, or remove the endTime line.`);
    if (realDate(e?.date) && realTime(e?.time) && realZone(c.timeZone) && !localTimeExists(e.date, e.time, c.timeZone)) out.push(`${at} ${e.time} on ${e.date} doesn't happen in ${c.timeZone}, because the clocks change that night. Pick another time for "${name}".`);
    if (realDate(e?.date) && realTime(e?.time) && realTime(e?.endTime) && realZone(c.timeZone)) {
      // An end time before the start is the next morning, so that is the day to check.
      const endDay = e.endTime.padStart(5, '0') <= e.time.padStart(5, '0') ? nextDay(e.date) : e.date;
      if (!localTimeExists(endDay, e.endTime, c.timeZone)) out.push(`${at} the endTime ${e.endTime} on ${endDay} doesn't happen in ${c.timeZone}, because the clocks change that night. Pick another end time for "${name}".`);
    }
    for (const k of ['public', 'openRsvp', 'privateAddress', 'livestream']) if (notSwitch(e?.[k])) out.push(switchMessage(at, `${k} for "${name}"`, typedValue(e[k])));
    // maps is a block of links, or false for none. Anything else, like 'false' or true, gives guests no map
    // links, whatever the hosts meant.
    if (e?.maps !== undefined && e.maps !== false && (!e.maps || typeof e.maps !== 'object' || Array.isArray(e.maps))) out.push(`${at} maps for "${name}" should be false with no quote marks, to leave out the map links, or a block like maps: { google: 'https://…' }, not ${typedValue(e.maps)}. To build the links from the address, remove the maps line.`);
    if (e?.openRsvp && !e?.public) out.push(`${at} "${name}" has openRsvp on but isn't public. Only an event the shared password can see can take replies from it, so turn public on too, or openRsvp off.`);
    if (e?.public && e?.privateAddress) out.push(`${at} "${name}" is both public and privateAddress. A private address can only go to invited households, so turn one of them off.`);
    if (c.rsvpBy && e?.date && realDate(c.rsvpBy) && realDate(e.date) && c.rsvpBy > e.date) out.push(`${at} rsvpBy is after the "${name}" event. Pick an earlier reply date.`);
  }
  const open = events.filter((e: { openRsvp?: boolean }) => e?.openRsvp);
  if (open.length > 1) out.push(`${at} openRsvp is on for ${open.length} events. The shared password form asks one yes or no, so only one event can take replies from it. Households reply for every event with their personal links.`);
  const slugs = events.map((e: { slug?: string }) => e?.slug);
  // Checked only when the list of pages is given, as the build gives it.
  if (pages && c.guide?.page && !pages.some((p) => p.slug === c.guide.page)) {
    out.push(`${at} guide.page is "${c.guide.page}", but there is no content/pages/${c.guide.page}.md, so the home page's button would lead to a missing page. Use one of: ${pages.map((p) => p.slug).join(', ') || 'no pages yet'}, or remove the guide block.`);
  }
  // A page the site can't show stops it for every signed-in guest, because every page's menu lists the pages.
  for (const p of pages ?? []) {
    const named = pageNameProblem(p.slug);
    if (named) out.push(named);
    if ('title' in p && !p.title) out.push(missingTitle(p.slug));
  }
  for (const p of pages ?? []) {
    for (const k of p.keys ?? []) {
      if (PAGE_KEYS.includes(k)) continue;
      // A misspelled for: would show an invite-only page to every guest, so an unknown setting stops the build.
      const near = PAGE_KEYS.find((known) => known === k.toLowerCase() || distance(known, k.toLowerCase()) <= (known.length > 4 ? 2 : 1));
      out.push(`content/pages/${p.slug}.md: "${k}:" isn't a page setting${near ? `. Did you mean "${near}:"?` : '.'} The settings are: ${PAGE_KEYS.join(', ')}.`);
    }
  }
  for (const p of pages ?? []) {
    const list = typeof p.for === 'string' ? [p.for] : p.for;
    if (list === undefined) continue;
    if (!Array.isArray(list)) { out.push(`content/pages/${p.slug}.md: for: should be a list like [ceremony, reception].`); continue; }
    // Without brackets, "for: luncheon, bowling" is one piece of text, read as a single slug with a comma in it.
    if (typeof p.for === 'string' && p.for.includes(',')) {
      out.push(`content/pages/${p.slug}.md: for: lists more than one event without brackets, so it's read as one name. Put the list in square brackets, like for: [${p.for.split(',').map((x) => x.trim()).filter(Boolean).join(', ')}].`);
      continue;
    }
    // An empty for: would otherwise read as no for: at all, and show an invite-only page to every guest.
    if (!list.length) { out.push(`content/pages/${p.slug}.md: for: needs at least one event slug, like for: [${slugs[0] ?? 'party'}]. To show the page to everyone, delete the for: line.`); continue; }
    for (const s of list) if (!slugs.includes(s)) out.push(`content/pages/${p.slug}.md: for: names "${s}", which isn't an event slug. The events are: ${slugs.join(', ')}.`);
  }
  // Two events with one slug are named the same way in every message about them, so each is said once.
  return [...new Set(out)];
}

/** The settings event.config.ts may have, at the top and inside each block (src/lib/config.ts explains each). */
const CONFIG_KEYS: Record<string, string[]> = {
  '': ['sample', 'kind', 'siteName', 'doorTitle', 'showNameOnDoor', 'siteNameLines', 'hero', 'hosts', 'contact', 'placeLine', 'timeZone', 'rsvpBy', 'events', 'rsvp', 'theme', 'lang', 'doorLabel', 'guide'],
  hero: ['before', 'name', 'hebrewName', 'otherName', 'after'],
  otherName: ['text', 'lang', 'dir'],
  rsvp: ['noteLabel', 'askChildren', 'childrenHint', 'openIntro'],
  guide: ['page', 'label', 'title', 'text', 'button'],
  event: ['slug', 'title', 'label', 'date', 'time', 'endTime', 'place', 'address', 'note', 'public', 'openRsvp', 'privateAddress', 'maps', 'livestream'],
};

/** A place named as someone's home, like "At our home", "Grandma's house" or "The Lees' apartment". */
const atHome = /\b(?:home|residence|apartment)\b|(?:\b(?:our|my|their|your)|['’]s?)\s+(?:house|place|flat)\b/i;
/**
 * A street address as hosts type one into a sentence, like "Come by 14 Laurel Lane": a house number, one to
 * three capitalized words and a street word. Lowercase words after a number, like "15 minutes early", aren't one.
 */
const streetAddress = /(?<![\p{L}\p{N}])\d{1,6}[A-Za-z]?\s+(?:\p{Lu}[\p{L}'’.-]*\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Court|Ct|Boulevard|Blvd|Way|Place|Pl|Terrace|Ter|Circle|Cir|Parkway|Pkwy|Highway|Hwy|Trail|Trl|Row|Square|Sq|Close|Crescent|Cres|Grove|Mews)(?![\p{L}\p{N}])/u;
/**
 * Whether text holds a street address, typed out or as the search words of a map link, like
 * maps.google.com/?q=14+laurel+lane, where the words are joined by + and may be in lowercase.
 */
export function holdsStreetAddress(text: unknown): boolean {
  if (typeof text !== 'string') return false;
  if (streetAddress.test(text)) return true;
  return [...text.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)].some((m) => {
    let words = m[0].replace(/^https?:\/\/[^/?#]*/i, '');
    try {
      words = decodeURIComponent(words.replace(/\+/g, ' '));
    } catch {
      // A link with a stray % in it is read as typed.
    }
    const spaced = words.replace(/[/?#&=,;:@_+-]+/g, ' ').replace(/(?<![\p{L}\p{N}])\p{Ll}/gu, (c) => c.toUpperCase());
    return streetAddress.test(spaced);
  });
}

/**
 * Whether a privateAddress event's place reads as a street address, like '88 Hidden Lane, Millbrook'. The place
 * shows to every household that sees the event and stays in the repository, so a home's address there isn't
 * private, and a deploy stops on it (check-config.mjs) as it does on an address left in the event.
 */
export function privatePlaceLeft(e: any): boolean {
  const place = String(e?.place ?? '');
  return e?.privateAddress === true && (holdsStreetAddress(place) || /^\s*\d{1,6}[A-Za-z]?[ ,]+\p{L}/u.test(place));
}

/** What to do about a place privatePlaceLeft found. */
export function privatePlaceMessage(e: any): string {
  return `event.config.ts: the event "${e?.slug ?? e?.title ?? '?'}" has privateAddress: true, but its place ('${e?.place}') looks like a street address. The place shows to every household that can see the event, and it is in your code on GitHub, so the address isn't private there. Give the place a name instead, like 'At our home', and type the address in admin Settings, where only invited households see it (guides/06-rsvp-and-events.md).`;
}

/**
 * Whether a privateAddress event's note holds a street address, typed out or as the words of a map link. Every
 * household that sees the event reads the note, and it stays in the repository, so a deploy stops on it
 * (check-config.mjs) as it does on the place.
 */
export function privateNoteLeft(e: any): boolean {
  return e?.privateAddress === true && holdsStreetAddress(e?.note);
}

/** What to do about a note privateNoteLeft found. */
export function privateNoteMessage(e: any): string {
  return `event.config.ts: the note for the event "${e?.slug ?? e?.title ?? '?'}" looks like it holds a street address. The note is in your code on GitHub, and every household that can see the event reads it, so a home's address there isn't private. Take the address, or the map link that spells it, out of the note and type the address in admin Settings, where only invited households see it (guides/06-rsvp-and-events.md). If it's the address of somewhere else, like where to park, name that place in words instead, like 'the library parking lot'.`;
}

/** Minutes from the start to the end, with an end at or before the start read as the next day's, as src/lib/calendar.ts reads it. */
const minutesLong = (time: string, end: string) => {
  const at = (t: string) => Number(t.split(':')[0]) * 60 + Number(t.split(':')[1]);
  const m = at(end) - at(time);
  return m > 0 ? m : m + 24 * 60;
};

/**
 * Mistakes that don't stop the build but leave a setting doing nothing, or a page open to more guests than
 * the hosts may mean. A misspelled setting, like openRSVP, is read as missing, so it quietly stays off.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
/**
 * Whether an event has privateAddress: true and still an address typed in event.config.ts. The site never
 * shows it, but it is in the repository for good once committed, so a deploy stops on it (check-config.mjs)
 * and every other check warns.
 */
export function privateAddressLeft(e: any): boolean {
  const lines = Array.isArray(e?.address) ? e.address : typeof e?.address === 'string' ? [e.address] : [];
  return e?.privateAddress === true && lines.some((l: unknown) => String(l ?? '').trim());
}

/** What to do about an address privateAddressLeft found. */
export function privateAddressMessage(e: any): string {
  return `event.config.ts: the event "${e?.slug ?? e?.title ?? '?'}" has privateAddress: true and also an address. The site never shows that address, since a private one is typed on the admin Settings page, but it is still in your code on GitHub. Delete the address lines from that event and type the address in admin Settings instead (guides/06-rsvp-and-events.md).`;
}

export function configWarnings(c: any, pages: { slug: string; for?: unknown }[] = []): string[] {
  const out: string[] = [];
  if (!c || typeof c !== 'object') return out;
  const check = (obj: unknown, block: string, where: string) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
    const known = CONFIG_KEYS[block];
    for (const k of Object.keys(obj)) {
      if (known.includes(k)) continue;
      const near = known.find((n) => n.toLowerCase() === k.toLowerCase() || distance(n.toLowerCase(), k.toLowerCase()) <= (n.length > 4 ? 2 : 1));
      // A setting written one level too high, like hebrewName next to hero instead of inside it.
      const inside = block === '' ? ['hero', 'rsvp', 'guide'].find((b) => CONFIG_KEYS[b].includes(k)) : undefined;
      const inEvent = block === '' && CONFIG_KEYS.event.includes(k);
      const hint = near ? ` Did you mean "${near}"?` : inside ? ` It goes inside ${inside}, like ${inside}: { ${k}: … }.` : inEvent ? ' It goes inside one of the events.' : '';
      out.push(`event.config.ts: "${k}"${where} isn't a setting the site reads, so it changes nothing.${hint}`);
    }
  };
  check(c, '', '');
  for (const b of ['hero', 'rsvp', 'guide']) check(c[b], b, ` in ${b}`);
  check(c.hero?.otherName, 'otherName', ' in hero.otherName');
  const events = Array.isArray(c.events) ? c.events : [];
  for (const e of events) check(e, 'event', ` in the event "${e?.slug ?? e?.title ?? '?'}"`);
  // The shared guest password shows a public event to everyone who has it, and so every page listed for it.
  // A list of public events alone is a page for their guests, like a guide to the service. One that mixes
  // in invite-only events was most likely meant for invited households only.
  const open = events.filter((e: { public?: boolean }) => e?.public).map((e: { slug?: string }) => e?.slug);
  for (const p of pages) {
    const list = typeof p.for === 'string' ? [p.for] : Array.isArray(p.for) ? p.for : [];
    const shown = list.filter((s) => open.includes(s));
    if (shown.length && shown.length < list.length) {
      const names = shown.map((s) => `"${s}"`).join(' and ');
      out.push(`content/pages/${p.slug}.md: for: names ${names}, which ${shown.length === 1 ? 'is' : 'are'} public, so everyone with the shared guest password can read this page, not only the households invited to the other events listed. To keep it to invited households, take ${names} out of the list (guides/07-pages.md).`);
    }
  }
  // A typo in a 24-hour end time, like 09:00 for 21:00, reads as the next morning, and every guest's calendar
  // then holds the event overnight.
  for (const e of events) {
    if (!realTime(e?.time) || !realTime(e?.endTime)) continue;
    const long = minutesLong(e.time, e.endTime);
    if (long <= 12 * 60) continue;
    const length = `${Math.floor(long / 60)} hours${long % 60 ? ` ${long % 60} minutes` : ''}`;
    const overnight = e.endTime.padStart(5, '0') < e.time.padStart(5, '0');
    out.push(`event.config.ts: the event "${e?.slug ?? e?.title ?? '?'}" starts at ${e.time} and ends at ${e.endTime}${overnight ? ' the next day' : ''}, so guests' calendars show it lasting ${length}. If that's a mistake, check the endTime, which uses a 24-hour clock, like 21:00 for 9 PM. If the event really runs that long, you can leave it.`);
  }
  // A private address is typed on the admin Settings page and kept in the database. One also left here is
  // never shown, but it sits in the repository, where anyone who can read the code sees it.
  for (const e of events) {
    // The same goes for a home's address typed into the event's note, which every invited household reads.
    if (privateNoteLeft(e)) out.push(privateNoteMessage(e));
    else if (atHome.test(String(e?.place ?? '')) && holdsStreetAddress(e?.note)) {
      out.push(`event.config.ts: the note for the event "${e?.slug ?? e?.title ?? '?'}" looks like it holds a street address. The note is in your code on GitHub, and every household that can see the event reads it, so a home's address there isn't private. Take the address out of the note, add privateAddress: true to the event and type the address in admin Settings, where only invited households see it (guides/06-rsvp-and-events.md). If it isn't anyone's home address, you can leave it.`);
    }
    const lines = Array.isArray(e?.address) ? e.address : typeof e?.address === 'string' ? [e.address] : [];
    if (privatePlaceLeft(e)) out.push(privatePlaceMessage(e));
    if (privateAddressLeft(e)) out.push(privateAddressMessage(e));
    // An event at someone's home with its address typed here puts the home address in the repository, and on
    // the page of everyone who can see the event, which for a public one is everyone with the shared password.
    else if (e?.privateAddress !== true && lines.some((l: unknown) => String(l ?? '').trim()) && atHome.test(String(e?.place ?? ''))) {
      const who = e?.public === true ? 'everyone with the shared guest password' : 'every household invited to it';
      out.push(`event.config.ts: the event "${e?.slug ?? e?.title ?? '?'}" looks like it's at a home (place: '${e.place}'), and its address is typed here, so ${who} sees it, and it's in your code on GitHub. To show it only to invited households, delete the address lines, add privateAddress: true${e?.public === true ? ', take out public: true' : ''} and type the address in admin Settings (guides/06-rsvp-and-events.md). If it isn't anyone's home, you can leave it.`);
    }
  }
  // An after-party meant for the night of a wedding, typed with that day's date and a time like 00:30, is the
  // start of that day instead: it sorts first, and guests' calendars hold it the night before.
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const clock = (t: string) => t.padStart(5, '0');
  const named = (x: any) => x?.slug ?? x?.title ?? '?';
  for (const e of events) {
    if (!realTime(e?.time) || clock(e.time) >= '05:00' || typeof e?.date !== 'string' || !day.test(e.date)) continue;
    const later = events.filter((o: any) => o !== e && o?.date === e.date && realTime(o?.time) && clock(o.time) > clock(e.time)).sort((a: any, b: any) => clock(b.time).localeCompare(clock(a.time)))[0];
    if (!later) continue;
    const next = new Date(`${e.date}T12:00:00Z`);
    if (Number.isNaN(next.getTime()) || next.toISOString().slice(0, 10) !== e.date) continue;
    next.setUTCDate(next.getUTCDate() + 1);
    out.push(`event.config.ts: the event "${named(e)}" starts at ${e.time} on ${e.date}, in the first hours of that day, before the event "${named(later)}" at ${later.time} the same day. Guests see it listed first, and their calendars hold it the night before. If it starts after midnight following "${named(later)}", give it the next day's date, ${next.toISOString().slice(0, 10)}. If it really starts early on ${e.date}, you can leave it.`);
  }
  return out;
}

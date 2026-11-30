// Finds the sample's own made-up names, places and notes that are still in a site about to go live, so
// guests never read about a hotel, a venue or a host that doesn't exist. scripts/check-config.mjs runs it
// on every deploy except the kit's own demo, which shows the sample on purpose.
//
// A word list can't catch a sample promise that names nothing, like "a kiddush lunch follows", so every
// sample page and the sample event.config.ts also carry the line `sample: true`. The deploy stops until
// someone has read that file through and deleted the line.
//
// The words come from both kits' samples (the bar or bat mitzvah and the wedding). Whole phrases are
// matched, never a first name alone. The town of Quillmere is made up for the kits, so the word alone is
// enough. The sample's people have names real families have too, like a daughter named Avery or parents
// named Dana and Chris. So a page that names them counts by itself only when none of the site's own names
// (the name at the top of the home page, the hosts, the contact and the site's name) share them. That is a
// page still telling guests about the sample's child, or to ask the sample's parents, on a real family's
// site. A family that really is Dana and Chris has those names in its own config, so it passes.

import { pageSettings } from '../src/lib/validate.ts';

/**
 * The sample's made-up places, addresses and photo, which no real event has. 'Quillmere' alone catches every
 * sample place. The full addresses and hotels are listed too, so the deploy check names the exact words a
 * host has to find and change.
 */
export const SAMPLE_WORDS = [
  // Both samples are set in the town of Quillmere
  'Quillmere',
  // Bar or bat mitzvah sample
  '100 Quillmere Avenue', '250 Quillmere Wharf', 'Quillmere Wharf Hotel',
  // Wedding sample
  '48 Quillmere Orchard Road', '1 Quillmere Mill Road', 'Quillmere Creek Cottages',
  // Copies made from version 1.0.0 hold an older sample set in Riverbend, with its own venues, hotels and
  // promises, like a room block and a shuttle. Riverbend is a real place name too, so by itself it counts
  // only alongside another leftover (SAMPLE_PHRASES).
  'Congregation Beit Lev', '100 Willow Lane', '250 Harbor Street', 'Harbor Street Hotel', 'Riverbend Inn', 'Riverbend Community Garden', 'Riverbend Middle School',
  'The Old Mill at Riverbend', '1 Mill Race Way', '48 Orchard Road', 'Mill Creek Cottages', 'Riverbend Public Library',
  // Both samples show this photo
  'placeholder.png',
];

/**
 * The sample's people. Each is reported alongside another leftover. On its own it counts only when none of
 * the site's own names share its people (sampleStrangers), so a real family with one of these names passes.
 * The full names in SAMPLE_FULL_NAMES count on their own too, as below.
 */
export const SAMPLE_NAMES = [
  // Bar or bat mitzvah sample
  'Avery Rose Goldman', 'Avery’s Bat Mitzvah', 'A note for Avery', 'Dana and Chris', 'Dana or Chris',
  // Wedding sample
  'Jamie Park', 'Morgan Ellis', 'Jamie and Morgan', 'Jamie or Morgan', 'Jamie & Morgan', 'Alex Rivers', 'Chris Ellis', 'the Ellis home',
  // Version 1.0.0's samples asked guests to give these when they book a room
  'Goldman bat mitzvah', 'Park and Ellis wedding',
];

/**
 * The first names of the sample's people. A page that still names one of them, like "Avery chants from the
 * Torah", counts on its own when none of the site's own names is that name (sampleStrangers).
 */
export const SAMPLE_FIRST_NAMES = ['Avery', 'Dana', 'Chris', 'Jamie', 'Morgan'];

/**
 * Every word that names one of the sample's people, first names and family names, so a phrase like "the
 * Ellis home" is checked against the site's own names by its people and not by words like "home".
 */
const SAMPLE_PEOPLE = ['Avery', 'Rose', 'Goldman', 'Dana', 'Chris', 'Jamie', 'Park', 'Morgan', 'Ellis', 'Alex', 'Rivers'];

/**
 * The sample's people by their whole names. A real family may share one, but not two of them, and not the
 * name at the top of the home page. So two of these anywhere, or one in hero.name, means the sample's
 * people are still on the site even once its places are gone.
 */
export const SAMPLE_FULL_NAMES = ['Avery Rose Goldman', 'Jamie Park', 'Morgan Ellis', 'Alex Rivers', 'Chris Ellis'];

/**
 * Sample wording a real event may well use too, like its own dress code. Each one is reported only
 * alongside another leftover, so a site with none of the sample's made-up places is never stopped by it.
 */
export const SAMPLE_PHRASES = ['Biscuit', 'mill barn', 'Orchard Hall', 'borrowed umbrella', 'Garden formal', 'Riverbend', 'The Lantern Room', 'Orchard House', 'Willow Lane'];

/**
 * Page files only the sample has. They are named after the sample's child, whom a real family may share a
 * name with, so they count only alongside another leftover too.
 */
export const SAMPLE_FILES = ['about-avery.md'];

/** The line that marks a file as the kit's untouched sample. */
export const SAMPLE_FLAG = 'sample: true';
const FLAG_LINE = /^sample[ \t]*:[ \t]*true[ \t]*(#.*)?$/m;
// The config's flag is true, not a string, so configText marks it with a character no setting holds.
const CONFIG_FLAG = `\u0000${SAMPLE_FLAG}`;
/** Whether a page's settings block, or the config's text, carries the flag. */
const flagged = (text) => text.startsWith(CONFIG_FLAG) || FLAG_LINE.test(pageSettings(text) ?? '');
// configText marks the home page's name the same way, so the check can tell it from the other settings.
const HERO_MARK = '\u0000hero.name: ';
// The hosts, the contact and the site's name are marked too, as the site's own names (ownNames).
const OWN_MARK = '\u0000own: ';

/** A note to the hosts in the sample's visible text, like "(Hosts: add the link here.)". */
export const HOST_NOTE = '(Hosts:';

/**
 * The sample's gift and charity links point at example.com, which belongs to nobody, so a guest who taps one
 * lands on an empty page. No real site links there, so a link like this counts on its own, with no other
 * leftover, and KEEP_SAMPLE_WORDS doesn't pass it.
 */
export const STAND_IN_HOSTS = ['example.com', 'example.net', 'example.org'];
const STAND_IN_LINK = /https?:\/\/(?:[^\s\/?#@)\]>"'<]*\.)?(example\.(?:com|net|org))(?![\w-]|\.[\w-])/gi;

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const matcher = (word) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(word)}(?![\\p{L}\\p{N}])`, 'iu');

/** Every string in event.config.ts, as one piece of text. */
export function configText(config) {
  const out = config?.sample === true ? [CONFIG_FLAG] : [];
  if (typeof config?.hero?.name === 'string') out.push(`${HERO_MARK}${config.hero.name}`);
  for (const k of ['hosts', 'contact', 'siteName']) if (typeof config?.[k] === 'string') out.push(`${OWN_MARK}${config[k]}`);
  const walk = (v) => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(config);
  return out.join('\n');
}

/**
 * Each kit's untouched sample as its event.config.ts has it: the name at the top of the home page, the town
 * line, and each event's slug, title, date and place. A real event differs in at least one of these.
 */
export const SAMPLE_EVENTS = [
  // Bar or bat mitzvah sample
  { hero: 'Avery Rose Goldman', placeLine: 'Quillmere', events: [['shabbat', 'Shabbat Dinner', '2027-05-14', 'At our home'], ['service', 'Shabbat Morning Service', '2027-05-15', 'Quillmere Hebrew Congregation'], ['party', 'Evening Celebration', '2027-05-16', 'The Quillmere Boathouse']] },
  // Wedding sample
  { hero: 'Jamie Park & Morgan Ellis', placeLine: 'Quillmere', events: [['rehearsal-dinner', 'Rehearsal Dinner', '2027-09-17', 'Quillmere Orchard Hall'], ['ceremony', 'Ceremony', '2027-09-18', 'Quillmere Mill'], ['reception', 'Reception', '2027-09-18', 'Quillmere Mill'], ['farewell-brunch', 'Farewell Brunch', '2027-09-19', 'At the Ellis home']] },
];

const eventKeys = (events) => events.map((e) => JSON.stringify(e)).sort().join('\n');

/**
 * Whether event.config.ts is still the kit's own sample: the line "sample: true", one of the sample's made-up
 * places, and the sample's own names, events, dates and places exactly as SAMPLE_EVENTS has them. Demo mode
 * prints its passwords on the door for anyone, so the site (src/demo/seed.ts) and the build's checks
 * (scripts/check-config.mjs) both run a demo only where this holds. A copy that kept the sample's line and a
 * sample word but holds a real event's names or dates would otherwise show them next to those passwords.
 */
export function holdsSample(config) {
  const text = configText(config).toLowerCase();
  if (config?.sample !== true || !SAMPLE_WORDS.some((w) => text.includes(w.toLowerCase()))) return false;
  const own = eventKeys((Array.isArray(config.events) ? config.events : []).map((e) => [e?.slug, e?.title, e?.date, e?.place]));
  return SAMPLE_EVENTS.some((s) => s.hero === config.hero?.name && s.placeLine === config.placeLine && eventKeys(s.events) === own);
}

const nameWords = (text) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

/** Every word of the site's own names, as configText marks them in event.config.ts. */
function ownNames(texts) {
  const lines = Object.values(texts).flatMap((text) => text.split('\n').filter((l) => l.startsWith(HERO_MARK) || l.startsWith(OWN_MARK)));
  return new Set(lines.flatMap(nameWords));
}

/**
 * Whether a sample name or phrase names only people who aren't the site's own: none of the sample people it
 * names is a word of the hero name, the hosts, the contact or the site's name.
 */
function sampleStrangers(word, own) {
  const people = nameWords(word).filter((w) => SAMPLE_PEOPLE.some((p) => p.toLowerCase() === w));
  return people.length > 0 && !people.some((w) => own.has(w));
}

/** Notes like <!-- Hosts: ... --> are dropped when the site is built (astro.config.mjs), so they are left out. */
export const visibleText = (markdown) => markdown.replace(/<!--[\s\S]*?(-->|$)/g, ' ');

/**
 * Returns each leftover with the files it was found in. `texts` maps a file name to the text a guest
 * could read from it. `keep` lists words the hosts chose to keep, as KEEP_SAMPLE_WORDS gives them.
 */
export function findSampleLeftovers(texts, { photos = [], keep = [] } = {}) {
  // Command Prompt keeps the quote marks in set KEEP_SAMPLE_WORDS="Quillmere", and a value pasted into
  // Cloudflare's Build variables keeps any it was copied with, so they are taken off each word.
  const kept = new Set(keep.map((k) => k.trim().replace(/^["'\u2018\u2019\u201c\u201d]+|["'\u2018\u2019\u201c\u201d]+$/g, '').trim().toLowerCase()).filter(Boolean));
  const found = [];
  const marked = Object.entries(texts).filter(([, text]) => flagged(text)).map(([file]) => file);
  if (marked.length) found.push({ word: SAMPLE_FLAG, where: marked });
  const look = (words) => {
    for (const word of words) {
      if (kept.has(word.toLowerCase())) continue;
      const re = matcher(word);
      const where = Object.entries(texts).filter(([, text]) => (word === HOST_NOTE ? text.includes(HOST_NOTE) : re.test(text))).map(([file]) => file);
      if (word === 'placeholder.png' && photos.includes('placeholder.png')) where.push('content/photos');
      if (where.length) found.push({ word, where });
    }
  };
  look([...SAMPLE_WORDS, HOST_NOTE]);
  const heroNames = Object.values(texts).flatMap((text) => text.split('\n').filter((l) => l.startsWith(HERO_MARK)));
  const fullNames = SAMPLE_FULL_NAMES.filter((n) => !kept.has(n.toLowerCase()) && Object.values(texts).some((text) => matcher(n).test(text)));
  const sampleCast = fullNames.length >= 2 || fullNames.some((n) => heroNames.some((l) => matcher(n).test(l)));
  const own = ownNames(texts);
  const before = found.length;
  if (found.length || sampleCast) {
    for (const f of SAMPLE_FILES) {
      const where = Object.keys(texts).filter((file) => file === f || file.endsWith(`/${f}`));
      if (where.length && !kept.has(f)) found.push({ word: f, where });
    }
    look([...SAMPLE_NAMES, ...SAMPLE_PHRASES]);
  } else {
    look(SAMPLE_NAMES.filter((n) => sampleStrangers(n, own)));
  }
  // A first name inside a sample phrase on the same page, like "Dana" in "Dana or Chris", adds nothing new to
  // read, and once the hosts keep that phrase on purpose they mean its names too.
  const covered = (name, where) => where.every((file) => SAMPLE_NAMES.some((n) => nameWords(n).includes(name.toLowerCase()) && matcher(n).test(texts[file] ?? '')));
  const firstBefore = found.length;
  look(SAMPLE_FIRST_NAMES.filter((n) => sampleStrangers(n, own)));
  found.splice(firstBefore, found.length - firstBefore, ...found.slice(firstBefore).filter((f) => !covered(f.word, f.where)));
  for (const f of found.slice(before)) {
    // These names stop the deploy by themselves, so the message offers the way to keep them.
    if (sampleCast && fullNames.includes(f.word)) f.alone = fullNames;
    else if ((SAMPLE_NAMES.includes(f.word) || SAMPLE_FIRST_NAMES.includes(f.word)) && sampleStrangers(f.word, own)) f.stranger = true;
  }
  // Checked after the names, so a stand-in link alone never makes a family's own names count.
  for (const host of STAND_IN_HOSTS) {
    const where = Object.entries(texts).filter(([, text]) => [...text.matchAll(STAND_IN_LINK)].some((m) => m[1].toLowerCase() === host)).map(([file]) => file);
    if (where.length) found.push({ word: host, where });
  }
  return found;
}

/** One plain sentence about every leftover, for the deploy check. */
export function describeLeftovers(found) {
  const say = ({ word, where, alone, stranger }) => {
    if (word === SAMPLE_FLAG) return `The line "${SAMPLE_FLAG}" at the top of ${where.join(', ')}. Each of these files is still the kit's sample, with wording, dress codes and promises that may not fit your event. Read each one through, change every detail to yours, and then delete that line from it`;
    if (SAMPLE_FILES.includes(word)) return `The sample's own page ${where.join(', ')}. If it's about your own child of that name, that's fine, and it stops counting once the rest of this list is gone. Otherwise rename the file for your own page, or delete it`;
    if (STAND_IN_HOSTS.includes(word)) return `A link to ${word} in ${where.join(', ')}. It's a stand-in from the sample. Put in the real page, or take that line out`;
    if (alone) return `"${word}" in ${where.join(', ')}. It's one of the sample's made-up people, and ${alone.length > 1 ? `with ${alone.filter((n) => n !== word).map((n) => `"${n}"`).join(' and ')} also still there` : 'as the name at the top of the home page'} the sample's people would still be on your site. Put in your own names. If these really are yours, keep them on purpose with the variable KEEP_SAMPLE_WORDS, for example KEEP_SAMPLE_WORDS="${alone.join(',')}"`;
    if (stranger) return `"${word}" in ${where.join(', ')}. It names one of the sample's made-up people, and none of your own names in event.config.ts (hero.name, hosts, contact or siteName) is that name, so guests would read about someone who isn't part of your event. Put in your own names. If this really is someone at your event, keep it on purpose with the variable KEEP_SAMPLE_WORDS, for example KEEP_SAMPLE_WORDS="${word}"`;
    if (SAMPLE_NAMES.includes(word)) return `"${word}" in ${where.join(', ')}. If this is your own name, or your child's, that's fine: it stops counting by itself once the rest of this list is gone, so it needs no KEEP_SAMPLE_WORDS`;
    return `${word === HOST_NOTE ? 'A "(Hosts: …)" note' : `"${word}"`} in ${where.join(', ')}`;
  };
  const list = found.map((f) => `\n      ${say(f)}`).join('');
  // The example is a word this site really holds, so it never names the other kit's sample. A name needs no
  // variable, since it stops counting with the rest, so it is never the example.
  const example = found.map((f) => f.word).find((w) => w !== SAMPLE_FLAG && w !== HOST_NOTE && !SAMPLE_FILES.includes(w) && !SAMPLE_NAMES.includes(w) && !SAMPLE_FIRST_NAMES.includes(w) && !STAND_IN_HOSTS.includes(w));
  const keep = example ? ` If one of these really is yours, like a venue that shares a sample's name, keep it on purpose with the variable KEEP_SAMPLE_WORDS, for example KEEP_SAMPLE_WORDS="${example}" (guides/01-setup.md, "If something goes wrong").` : '';
  return `The sample's made-up text is still in your site, so guests would read it:${list}\n    Replace each with your own words, or remove it (START-HERE.md, step 6). Notes inside <!-- Hosts: --> are fine, because they never reach guests.${keep}`;
}

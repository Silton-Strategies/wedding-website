// Finds the sample's own made-up names, places and notes that are still in a site about to go live, so
// guests never read about a hotel, a venue or a host that doesn't exist. scripts/check-config.mjs runs it
// on every deploy except the kit's own demo, which shows the sample on purpose.
//
// A word list can't catch a sample promise that names nothing, like "a kiddush lunch follows", so every
// sample page and the sample event.config.ts also carry the line `sample: true`. The deploy stops until
// someone has read that file through and deleted the line.
//
// A host's assistant may put the family's names and town in place of the sample's with find and replace,
// which leaves the sample's made-up stories, hotels and venues behind under the new names. So the check
// also looks for the sample's own sentences, which a name swap leaves as they were, and for the sample's
// places with another word in place of Quillmere (SAMPLE_STORIES, SAMPLE_SENTENCES, SAMPLE_PLACE_KINDS).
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
 * Parts of the sample's sentences that tell a made-up story, like a child's hobbies or how a couple met, that
 * no real family would write the same way. Each one counts on its own. They hold no names, so they are still
 * there after the sample's names are swapped for a family's own, and no commas, so each one can be kept
 * with KEEP_SAMPLE_WORDS.
 */
export const SAMPLE_STORIES = [
  // Bar or bat mitzvah sample
  "bakes the family's favorite lemon cake", 'has read every mystery in the library twice', 'which grows vegetables for the local food pantry',
  'helps grow food for the pantry',
  // Wedding sample
  'met on a rainy Tuesday', 'left an umbrella behind', 'ran three blocks to return it', 'has since been retired with honors',
  'one very loud cat later', 'in the exact spot where they had their first picnic', 'Biscuit the cat', 'bringing the rings (in spirit only)',
  'a borrowed umbrella turned into a wedding', 'saving for a trip to the coast', 'small cabins a short walk from the venue',
  'rideshares can drop you at the garden gate',
];

/**
 * Parts of the sample's sentences about its hotels, parking, plans and promises. A real event could say one
 * of these too, so they count once a site's pages hold SENTENCES_ENOUGH of them, which a page left as the
 * sample's does, or alongside another leftover.
 */
export const SAMPLE_SENTENCES = [
  // Bar or bat mitzvah sample
  'plays the cello', 'make an easy base for the weekend', 'with a free breakfast', 'near restaurants and shops', 'airport is twenty minutes from downtown',
  'both hotels have parking', 'the riverside trail is lovely in May', 'the farmers market runs Sunday mornings on Main Street',
  'has a small lot and plenty of street parking', 'a list of local ride services at the coat check', "there's a table for it by the door",
  'has a parking lot behind the building', 'the closer of the two hotels on the Travel page', 'The service lasts about two and a half hours',
  'toss soft candies toward the front', "We'll share a few family photos afterward", 'A kiddush lunch follows in the social hall',
  'A relaxed dinner with family and close friends to welcome Shabbat',
  // Wedding sample
  'The ceremony lasts about 45 minutes', 'a friend will read a short poem', 'say the vows we wrote for each other', 'a few things for our kitchen',
  'where it all started', 'Two places are close to the venue', 'airport is thirty minutes away', 'Drinks and snacks while we take photos',
  'Evenings in September can be cool', 'please plan for a sitter', 'Please arrive 15 minutes early to find a seat', 'with chairs for everyone',
  'one last goodbye before everyone heads home',
];
/** How many of SAMPLE_SENTENCES a site's pages hold before they count on their own. */
export const SENTENCES_ENOUGH = 3;

/**
 * The second half of the sample's place names, like the Boathouse of "The Quillmere Boathouse". Three of
 * them after the same word, like "Millbrook Boathouse", "Millbrook Wharf" and "Millbrook Hebrew
 * Congregation", are the sample's places with the town's name swapped. One counts alongside another leftover.
 */
export const SAMPLE_PLACE_KINDS = ['Wharf Hotel', 'Hebrew Congregation', 'Community Garden', 'Creek Cottages', 'Public Library', 'Orchard Hall', 'Orchard Road', 'Mill Road', 'Boathouse', 'Wharf'];
// Kinds of place any town has. They are named only once the word before them names one of the sample's places.
const PLAIN_PLACE_KINDS = ['Inn', 'Mill', 'Avenue'];
// Words that start a place name in an ordinary sentence, like "The Boathouse", and so don't stand for a town.
const NOT_A_TOWN = new Set(['the', 'a', 'an', 'at', 'our', 'my', 'your', 'their', 'to', 'in', 'on', 'by', 'of', 'and', 'for', 'from', 'near', 'main', 'old', 'new', 'local', 'city', 'town', 'downtown', 'county', 'village']);
const PLACE = new RegExp(`(?<![\\p{L}\\p{N}])(\\p{Lu}[\\p{L}\\p{N}'’-]*)[ \\t]+(${[...SAMPLE_PLACE_KINDS, ...PLAIN_PLACE_KINDS].join('|')})(?![\\p{L}\\p{N}])`, 'gu');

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
// A page's own line breaks, curly apostrophes and spacing don't change what a sentence says.
const plain = (text) => text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
const wordingIn = (wording, text) => matcher(plain(wording)).test(plain(text));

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
 * line, the site's name, the hosts and the contact, and each event's slug, title, date, times, place, address
 * and note. A real event differs in at least one of these, even one that kept the sample's events.
 */
export const SAMPLE_EVENTS = [
  // Bar or bat mitzvah sample
  {
    hero: 'Avery Rose Goldman', placeLine: 'Quillmere', siteName: 'Avery’s Bat Mitzvah', siteNameLines: ['Avery’s', 'Bat Mitzvah'], hosts: 'Dana and Chris', contact: 'Dana or Chris',
    events: [
      { slug: 'shabbat', title: 'Shabbat Dinner', date: '2027-05-14', time: '18:30', endTime: '21:00', place: 'At our home', note: 'A relaxed dinner with family and close friends to welcome Shabbat, the Jewish day of rest.' },
      { slug: 'service', title: 'Shabbat Morning Service', date: '2027-05-15', time: '10:00', endTime: '12:30', place: 'Quillmere Hebrew Congregation', address: ['100 Quillmere Avenue', 'Quillmere'], note: 'A kiddush lunch follows in the social hall.' },
      { slug: 'party', title: 'Evening Celebration', date: '2027-05-16', time: '17:00', endTime: '21:00', place: 'The Quillmere Boathouse', address: ['250 Quillmere Wharf', 'Quillmere'], note: 'Dinner, dancing and dessert. Cocktail attire.' },
    ],
  },
  // Wedding sample
  {
    hero: 'Jamie Park & Morgan Ellis', placeLine: 'Quillmere', siteName: 'Jamie & Morgan', siteNameLines: ['Jamie', '& Morgan'], hosts: 'Jamie and Morgan', contact: 'Jamie or Morgan',
    events: [
      { slug: 'rehearsal-dinner', title: 'Rehearsal Dinner', date: '2027-09-17', time: '18:30', endTime: '21:30', place: 'Quillmere Orchard Hall', address: ['48 Quillmere Orchard Road', 'Quillmere'], note: 'A dinner the night before the wedding, after a run-through of the ceremony, for family and the wedding party. Casual dress.' },
      { slug: 'ceremony', title: 'Ceremony', date: '2027-09-18', time: '16:00', endTime: '16:45', place: 'Quillmere Mill', address: ['1 Quillmere Mill Road', 'Quillmere'], note: 'Outdoors in the garden, with chairs for everyone. Please arrive 15 minutes early to find a seat.' },
      { slug: 'reception', title: 'Reception', date: '2027-09-18', time: '17:00', endTime: '23:00', place: 'Quillmere Mill', address: ['1 Quillmere Mill Road', 'Quillmere'], note: 'Drinks on the lawn, then dinner and dancing in the mill barn.' },
      { slug: 'farewell-brunch', title: 'Farewell Brunch', date: '2027-09-19', time: '10:00', endTime: '12:00', place: 'At the Ellis home', note: 'Bagels, coffee and one last goodbye before everyone heads home.' },
    ],
  },
];

/** What of each event SAMPLE_EVENTS holds, so an address added to the sample's home event counts as a change. */
const EVENT_FIELDS = ['slug', 'title', 'date', 'time', 'endTime', 'place', 'address', 'note'];
/** What of the whole site SAMPLE_EVENTS holds, compared as they are, with the home page's name read from hero. */
const SITE_FIELDS = ['placeLine', 'siteName', 'siteNameLines', 'hosts', 'contact'];
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const eventKeys = (events) => events.map((e) => JSON.stringify(EVENT_FIELDS.map((k) => e?.[k] ?? null))).sort().join('\n');

/**
 * Whether event.config.ts is still the kit's own sample: the line "sample: true", one of the sample's made-up
 * places, and the sample's own names, hosts, contact, events, dates, times, places, addresses and notes exactly
 * as SAMPLE_EVENTS has them. Demo mode prints its passwords on the door for anyone, so the site
 * (src/demo/seed.ts) and the build's checks (scripts/check-config.mjs) both run a demo only where this holds. A
 * copy that kept the sample's line and a sample word but holds a real event's names, venue or dates would
 * otherwise show them next to those passwords.
 */
export function holdsSample(config) {
  const text = configText(config).toLowerCase();
  if (config?.sample !== true || !SAMPLE_WORDS.some((w) => text.includes(w.toLowerCase()))) return false;
  const own = eventKeys(Array.isArray(config.events) ? config.events : []);
  return SAMPLE_EVENTS.some((s) => s.hero === config.hero?.name && SITE_FIELDS.every((k) => same(s[k], config[k])) && eventKeys(s.events) === own);
}

/** The photo both samples show, the only one in the kit's content/photos. */
export const SAMPLE_PHOTO = 'placeholder.png';
/** The kinds of photo the site serves from content/photos (src/pages/photos/[name].ts). */
const PHOTO = /\.(jpe?g|png|webp|avif|gif)$/i;

/**
 * What in content/ isn't the kit's sample: each page without the line "sample: true", and each photo but the
 * sample's own. Demo mode shows every page and photo next to its published password, so the site
 * (src/demo/seed.ts) and the build's checks (scripts/check-config.mjs) refuse it while any of these is there,
 * as they do for an event.config.ts that isn't the sample's. `pages` maps each page's file to whether it is
 * marked as the sample's, and `photos` lists the files in content/photos.
 */
export function ownContent({ pages = {}, photos = [] }) {
  return [
    ...Object.entries(pages).filter(([, sample]) => !sample).map(([f]) => f),
    ...photos.filter((p) => PHOTO.test(p) && p !== SAMPLE_PHOTO).map((p) => `content/photos/${p}`),
  ];
}

/** Whether a page's text, settings block and all, has the line "sample: true". */
export const samplePage = (text) => FLAG_LINE.test(pageSettings(text) ?? '');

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
  const keptWording = new Set([...kept].map(plain));
  const wording = (list) => list.filter((w) => !keptWording.has(plain(w))).map((w) => ({ word: w, where: Object.entries(texts).filter(([, text]) => wordingIn(w, text)).map(([file]) => file), kind: 'wording' })).filter((f) => f.where.length);
  found.push(...wording(SAMPLE_STORIES));
  const sentences = wording(SAMPLE_SENTENCES);
  // An event's note in event.config.ts is a line or two a family often keeps as it is, like "Please arrive 15
  // minutes early to find a seat", so only the sentences on pages count toward the ones that stop by themselves.
  const onPages = sentences.filter((f) => f.where.some((file) => file !== 'event.config.ts')).length >= SENTENCES_ENOUGH;
  if (onPages) found.push(...sentences);
  const places = samplePlaces(texts, kept);
  found.push(...places.filter((p) => p.alone));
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
    if (!onPages) found.push(...sentences);
    found.push(...places.filter((p) => !p.alone));
    // A phrase inside longer sample wording on the same page, like "Biscuit" in "Biscuit the cat", is named once, as the longer one.
    const longer = (f) => SAMPLE_PHRASES.includes(f.word) && f.where.every((file) => found.some((g) => g.kind && g.where.includes(file) && g.word.toLowerCase().includes(f.word.toLowerCase())));
    for (let i = found.length - 1; i >= 0; i--) if (longer(found[i])) found.splice(i, 1);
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

/**
 * The sample's places with another word where its town's name was, like "Millbrook Boathouse", each marked
 * alone when that word stands before three kinds of the sample's places, as a town swapped by find and
 * replace does. A word that is a sample word itself, like Quillmere, is already reported as one.
 */
function samplePlaces(texts, kept) {
  const towns = new Map();
  for (const [file, text] of Object.entries(texts)) {
    for (const m of text.matchAll(PLACE)) {
      const town = m[1].replace(/['’]s$/, '');
      const key = town.toLowerCase();
      if (NOT_A_TOWN.has(key) || [...SAMPLE_WORDS, ...SAMPLE_PHRASES].some((w) => w.toLowerCase() === key)) continue;
      const word = `${town} ${m[2]}`;
      if (kept.has(word.toLowerCase())) continue;
      if (!towns.has(key)) towns.set(key, new Map());
      const named = towns.get(key);
      if (!named.has(word)) named.set(word, { word, where: [], kind: 'place', type: m[2] });
      if (!named.get(word).where.includes(file)) named.get(word).where.push(file);
    }
  }
  const out = [];
  for (const named of towns.values()) {
    const kinds = new Set([...named.values()].map((p) => p.type).filter((t) => SAMPLE_PLACE_KINDS.includes(t)));
    if (!kinds.size) continue;
    for (const p of named.values()) out.push({ word: p.word, where: p.where, kind: 'place', alone: kinds.size >= 3 });
  }
  return out;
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
  // Sample wording and places are listed together, by file, since a page left as the sample's holds many.
  const byFile = (kind) => {
    const files = new Map();
    for (const f of found.filter((x) => x.kind === kind)) for (const file of f.where) files.set(file, [...(files.get(file) ?? []), `"${f.word}"`]);
    return [...files].map(([file, words]) => `${words.join(', ')} in ${file}`).join('. ');
  };
  const grouped = [
    ['wording', (all) => `The sample's own wording about its made-up family, places or plans, which may not be true of your event: ${all}`],
    ['place', (all) => `The sample's made-up places, with another name where the sample's town was, so guests could look for a place that isn't part of your event: ${all}`],
  ].filter(([kind]) => found.some((f) => f.kind === kind)).map(([kind, said]) => said(byFile(kind)));
  const list = [...found.filter((f) => !f.kind).map(say), ...grouped].map((line) => `\n      ${line}`).join('');
  // The example is a word this site really holds, so it never names the other kit's sample. A name needs no
  // variable, since it stops counting with the rest, so it is never the example. Nor is a line of the sample's
  // made-up story, which is never true of a real event, so the message can't read as advice to keep one. Of the
  // plainer sentences, one in an event's note in event.config.ts is the likeliest to be kept on purpose.
  const keepable = found.map((f) => f.word).filter((w) => w !== SAMPLE_FLAG && w !== HOST_NOTE && !SAMPLE_FILES.includes(w) && !SAMPLE_NAMES.includes(w) && !SAMPLE_FIRST_NAMES.includes(w) && !STAND_IN_HOSTS.includes(w) && !SAMPLE_STORIES.includes(w));
  const inConfig = (w) => SAMPLE_SENTENCES.includes(w) && found.some((f) => f.word === w && f.where.includes('event.config.ts'));
  const example = SAMPLE_SENTENCES.includes(keepable[0]) ? (keepable.find(inConfig) ?? keepable[0]) : keepable[0];
  const story = found.some((f) => SAMPLE_STORIES.includes(f.word));
  const keep = example ? ` If one of these really is yours, like a venue that shares a sample's name or a sentence that's true of your event too, keep it on purpose with the variable KEEP_SAMPLE_WORDS, for example KEEP_SAMPLE_WORDS="${example}" (guides/01-setup.md, "If something goes wrong").`
    : story ? ` If one of these sentences really is true of your event, keep it on purpose by listing it, word for word, in the variable KEEP_SAMPLE_WORDS (guides/01-setup.md, "If something goes wrong").` : '';
  return `The sample's made-up text is still in your site, so guests would read it:${list}\n    Replace each with your own words, or remove it (START-HERE.md, step 6). Notes inside <!-- Hosts: --> are fine, because they never reach guests.${keep}`;
}

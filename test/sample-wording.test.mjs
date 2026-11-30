// A host's assistant may swap the sample's names and town for the family's own with find and replace, delete
// every `sample: true` line and the stand-in links, and leave every sentence as it was. These fail if the
// sample's made-up stories, hotels and venues could then go live under the family's names, or if a real
// host's own words that share an ordinary word or two with the sample were stopped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { kitVariants, kitWorkspace, variantsDir } from './support/sample-shape.mjs';
import { configText, describeLeftovers, findSampleLeftovers, visibleText, SAMPLE_FIRST_NAMES, SAMPLE_FULL_NAMES, SAMPLE_NAMES, SAMPLE_SENTENCES, SENTENCES_ENOUGH } from '../scripts/sample-check.mjs';

const words = (found) => found.map((f) => f.word);
const lior = { siteName: 'Lior’s Bar Mitzvah', hosts: 'Rina and Gil', contact: 'Rina or Gil', hero: { name: 'Lior Adler' }, placeLine: 'Millbrook' };

/** The sample's people and town swapped for made-up ones of the host's, longest first, as find and replace does it. */
function swapped(text) {
  const people = [...SAMPLE_NAMES, ...SAMPLE_FULL_NAMES, ...SAMPLE_FIRST_NAMES, 'Goldman', 'Ellis', 'Park'].sort((a, b) => b.length - a.length);
  for (const name of people) text = text.replace(new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'gu'), 'Lior Adler');
  return text.replaceAll('Quillmere', 'Millbrook').replace(/https:\/\/example\.com\/\w+/g, 'https://lakeside-garden.test/give');
}

test('a page that still tells the sample\'s story under the family\'s own names stops the deploy on its own', () => {
  const texts = {
    'event.config.ts': configText(lior),
    'content/pages/about.md': visibleText('Lior plays the cello, bakes the family\'s favorite lemon cake, and has read every mystery in the library twice.'),
  };
  const found = findSampleLeftovers(texts);
  assert.ok(words(found).includes('bakes the family\'s favorite lemon cake'), words(found).join(', '));
  assert.ok(words(found).includes('has read every mystery in the library twice'), words(found).join(', '));
  const said = describeLeftovers(found);
  assert.match(said, /The sample's own wording about its made-up family, places or plans, which may not be true of your event: "bakes the family's favorite lemon cake"/);
  // Line breaks and curly apostrophes, as a host's editor may save them, change nothing.
  assert.ok(words(findSampleLeftovers({ 'content/pages/about.md': 'Lior bakes the family’s\nfavorite lemon cake.' })).length);
  // A sentence that is really true of the family is kept on purpose with KEEP_SAMPLE_WORDS, straight or curly apostrophe.
  assert.deepEqual(findSampleLeftovers(texts, { keep: ['bakes the family’s favorite lemon cake', 'has read every mystery in the library twice', 'plays the cello'] }), []);
});

test('a real host\'s own words that share an ordinary word or two with the sample pass', () => {
  const mine = {
    'event.config.ts': configText({ ...lior, events: [{ place: 'The Boathouse', note: 'Dinner, dancing and lemon cake.' }] }),
    'content/pages/about.md': visibleText('Lior plays the piano and loves the Decatur Public Library. Our cat Biscuit says hello.'),
    'content/pages/travel.md': visibleText('The Hollyfield Inn has a free breakfast and parking. Rideshares are easy to find.'),
  };
  assert.deepEqual(findSampleLeftovers(mine), []);
});

test(`fewer than ${SENTENCES_ENOUGH} of the sample's plainer sentences pass alone, and ${SENTENCES_ENOUGH} stop the deploy`, () => {
  const sentences = SAMPLE_SENTENCES.slice(0, SENTENCES_ENOUGH);
  const page = (list) => ({ 'event.config.ts': configText(lior), 'content/pages/travel.md': visibleText(list.map((s) => `${s}.`).join(' ')) });
  assert.deepEqual(findSampleLeftovers(page(sentences.slice(0, -1))), []);
  assert.deepEqual(words(findSampleLeftovers(page(sentences))).sort(), [...sentences].sort());
  // Next to another leftover, even one of them is named.
  assert.ok(words(findSampleLeftovers({ ...page(sentences.slice(0, 1)), 'content/pages/story.md': 'Biscuit the cat brings the rings.' })).includes(sentences[0]));
});

test('an event\'s note kept from the sample doesn\'t count toward the plainer sentences that stop by themselves', () => {
  const note = { ...lior, events: [{ place: 'The Hollyfield Garden', note: 'Please arrive 15 minutes early to find a seat, with chairs for everyone. And one last goodbye before everyone heads home.' }] };
  assert.deepEqual(findSampleLeftovers({ 'event.config.ts': configText(note) }), []);
  assert.deepEqual(findSampleLeftovers({ 'event.config.ts': configText(note), 'content/pages/schedule.md': visibleText('Evenings in September can be cool, so bring a layer.') }), []);
  // The same sentences on the pages still stop the deploy, and next to another leftover the note's are named too.
  const pages = { 'event.config.ts': configText(note), 'content/pages/schedule.md': visibleText(SAMPLE_SENTENCES.slice(0, SENTENCES_ENOUGH).map((x) => `${x}.`).join(' ')) };
  assert.ok(words(findSampleLeftovers(pages)).includes('with chairs for everyone'));
});

test('the way to keep a sample sentence is shown with a plain one, never with a line of the sample\'s made-up story', () => {
  const note = { ...lior, events: [{ place: 'The Hollyfield Garden', note: 'Please arrive 15 minutes early to find a seat.' }] };
  const texts = { 'event.config.ts': configText(note), 'content/pages/travel.md': visibleText(`There are small cabins a short walk from the venue. ${SAMPLE_SENTENCES.slice(0, SENTENCES_ENOUGH).map((x) => `${x}.`).join(' ')}`) };
  const said = describeLeftovers(findSampleLeftovers(texts));
  assert.match(said, /for example KEEP_SAMPLE_WORDS="Please arrive 15 minutes early to find a seat"/);
  assert.doesNotMatch(said, /KEEP_SAMPLE_WORDS="small cabins/);
  // With only a story left, the message still says how to keep one, without offering it as the example.
  const story = describeLeftovers(findSampleLeftovers({ 'event.config.ts': configText(lior), 'content/pages/travel.md': visibleText('There are small cabins a short walk from the venue.') }));
  assert.match(story, /"small cabins a short walk from the venue" in content\/pages\/travel\.md/);
  assert.match(story, /keep it on purpose by listing it, word for word, in the variable KEEP_SAMPLE_WORDS/);
  assert.doesNotMatch(story, /KEEP_SAMPLE_WORDS="/);
});

test('the sample\'s venues with the town\'s name swapped stop the deploy, and a real venue that shares one kind of name passes', () => {
  const config = { ...lior, events: [{ place: 'Millbrook Hebrew Congregation', address: ['100 Millbrook Avenue', 'Millbrook'] }, { place: 'The Millbrook Boathouse', address: ['250 Millbrook Wharf', 'Millbrook'] }] };
  const found = findSampleLeftovers({ 'event.config.ts': configText(config) });
  for (const place of ['Millbrook Hebrew Congregation', 'Millbrook Boathouse', 'Millbrook Wharf', 'Millbrook Avenue']) assert.ok(words(found).includes(place), `${place}: ${words(found).join(', ')}`);
  assert.match(describeLeftovers(found), /The sample's made-up places, with another name where the sample's town was/);
  assert.deepEqual(findSampleLeftovers({ 'event.config.ts': configText(config) }, { keep: ['Millbrook Hebrew Congregation', 'Millbrook Boathouse', 'Millbrook Wharf', 'Millbrook Avenue'] }), []);
  // One of the kinds alone, like a real boathouse or library, isn't the sample's.
  const real = { ...lior, events: [{ place: 'The Millbrook Boathouse', address: ['12 Millbrook Avenue', 'Millbrook'] }] };
  assert.deepEqual(findSampleLeftovers({ 'event.config.ts': configText(real) }), []);
  // Next to the sample's story, it is named.
  assert.ok(words(findSampleLeftovers({ 'event.config.ts': configText(real), 'content/pages/story.md': 'Biscuit the cat brings the rings.' })).includes('Millbrook Boathouse'));
});

// In the maintainers' workspace, each kit's own sample, swapped by find and replace the way the setup review
// found it, with the sample lines, stand-in links and photo lines gone.
test('each kit\'s sample, personalized by find and replace alone, still stops the deploy', { skip: !kitWorkspace && 'only in the kit\'s own workspace' }, async () => {
  const expected = {
    'brit-mitzvah': ['bakes the family\'s favorite lemon cake', 'with a free breakfast', 'Millbrook Boathouse', 'Millbrook Wharf Hotel'],
    wedding: ['met on a rainy Tuesday', 'Biscuit the cat', 'Millbrook Public Library', 'Millbrook Creek Cottages', 'Garden formal'],
  };
  assert.ok(kitVariants.length >= 2, kitVariants.join(', '));
  for (const kit of kitVariants) {
    const { default: config } = await import(pathToFileURL(`${variantsDir}${kit}/event.config.ts`).href);
    const mine = JSON.parse(swapped(JSON.stringify(config)));
    delete mine.sample;
    const texts = { 'event.config.ts': configText(mine) };
    const dir = `${variantsDir}${kit}/content/pages/`;
    for (const f of readdirSync(dir)) {
      const page = swapped(readFileSync(dir + f, 'utf8')).replace(/^sample[ \t]*:.*\n/m, '').split('\n').filter((l) => !l.includes('placeholder.png')).join('\n');
      texts[`content/pages/${f}`] = visibleText(page);
    }
    const found = words(findSampleLeftovers(texts));
    for (const left of expected[kit] ?? []) assert.ok(found.includes(left), `${kit}: ${left} in ${found.join(', ')}`);
    assert.ok(!found.some((w) => /Quillmere|example\.com|sample: true/.test(w)), `${kit}: only what a name swap leaves, ${found.join(', ')}`);
  }
});

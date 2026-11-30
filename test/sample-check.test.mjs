// The deploy check for the sample's made-up text. These fail if a sample name, the placeholder photo or a
// visible note to the hosts could reach guests again, or if a real host's own words were refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { kitVariants, kitWorkspace, variantsDir } from './support/sample-shape.mjs';
import { configText, describeLeftovers, findSampleLeftovers, visibleText, SAMPLE_FLAG, SAMPLE_WORDS, SAMPLE_NAMES } from '../scripts/sample-check.mjs';

const words = (found) => found.map((f) => f.word);

test('sample names, places and the placeholder photo are found, and hidden host notes are not', () => {
  const found = findSampleLeftovers({
    'content/pages/travel.md': visibleText('Stay at the Quillmere Inn.\n<!-- Hosts: (Hosts: hidden) this note does not show. -->\n![A photo](/photos/placeholder.png)'),
    'event.config.ts': configText({ hosts: 'Dana and Chris', events: [{ place: 'The Quillmere Boathouse', note: 'Dinner in the mill barn.' }] }),
  }, { photos: ['placeholder.png'] });
  assert.deepEqual(words(found).sort(), ['Dana and Chris', 'Quillmere', 'mill barn', 'placeholder.png'].sort());
  assert.deepEqual(found.find((f) => f.word === 'placeholder.png').where, ['content/pages/travel.md', 'content/photos']);
});

test('a note to the hosts that shows on the page is found', () => {
  assert.deepEqual(words(findSampleLeftovers({ 'content/pages/faq.md': visibleText('Parking is behind the hall. (Hosts: confirm this.)') })), ['(Hosts:']);
});

test('a real host named Dana or Chris, or a word that only contains a sample name, passes', () => {
  const texts = { 'event.config.ts': configText({ hosts: 'Dana and Sam', contact: 'Chris', hero: { name: 'Jamie Parker' }, placeLine: 'Quillmereton' }) };
  assert.deepEqual(findSampleLeftovers(texts), []);
});

test('KEEP_SAMPLE_WORDS keeps the words the hosts name', () => {
  const texts = { 'event.config.ts': configText({ placeLine: 'Quillmere', place: 'Quillmere Creek Cottages' }) };
  // Keeping the town's name doesn't keep a longer sample name that holds it.
  assert.deepEqual(words(findSampleLeftovers(texts, { keep: [' quillmere'] })), ['Quillmere Creek Cottages']);
});

// A sample page or config left as it is can promise things no word list names, like a kiddush lunch or a
// dress code, so the deploy stops while any file still carries the sample's own line.
test('a page or config still marked as the sample stops the deploy until the line is deleted', () => {
  const page = '---\nsample: true  # The kit\'s sample page.\ntitle: Questions\n---\n\nA kiddush lunch follows in the social hall.\n';
  const config = { sample: true, events: [{ note: 'Cocktail attire.' }] };
  const found = findSampleLeftovers({ 'content/pages/faq.md': visibleText(page), 'event.config.ts': configText(config) });
  assert.deepEqual(found.find((f) => f.word === SAMPLE_FLAG)?.where, ['content/pages/faq.md', 'event.config.ts']);
  assert.match(describeLeftovers(found), /Read each one through, change every detail to yours, and then delete that line/);
  // A single word kept on purpose doesn't excuse a whole sample file.
  assert.ok(words(findSampleLeftovers({ 'event.config.ts': configText(config) }, { keep: ['sample: true', 'sample'] })).includes(SAMPLE_FLAG));
  // Once the line is gone, the same words pass, and "sample: true" in the page's text isn't the setting.
  const mine = { 'content/pages/faq.md': visibleText(page.replace(/^sample:.*\n/m, '')), 'event.config.ts': configText({ events: [{ note: 'sample: true' }] }) };
  assert.deepEqual(findSampleLeftovers(mine), []);
});

test('the sample’s own page file is found by its name next to the sample’s other words', () => {
  // A page named like the sample's may be the host's own child's, so alone it isn't a leftover.
  assert.deepEqual(words(findSampleLeftovers({ 'content/pages/about-avery.md': 'About our child' })), []);
  assert.ok(words(findSampleLeftovers({ 'content/pages/about-avery.md': 'About our child', 'event.config.ts': configText({ placeLine: 'Quillmere' }) })).includes('about-avery.md'));
});

// The maintainers keep the shared engine and both kits' samples side by side, with the samples in a
// variants folder next to the engine (CONTRIBUTING.md, "How the two kits are made"). There, check that
// every sample's own config and the pages that name a sample place are caught. A kit's own repository
// holds one sample, which the other tests cover, so this one is skipped there.
test('both kits\' untouched samples are caught', { skip: !kitWorkspace && 'only in the kit\'s own workspace' }, async () => {
  assert.ok(kitVariants.length >= 2, kitVariants.join(', '));
  for (const kit of kitVariants) {
    const { default: config } = await import(pathToFileURL(`${variantsDir}${kit}/event.config.ts`).href);
    assert.ok(findSampleLeftovers({ 'event.config.ts': configText(config) }).length > 0, `${kit} event.config.ts`);
    const dir = `${variantsDir}${kit}/content/pages/`;
    const texts = Object.fromEntries(readdirSync(dir).map((f) => [f, visibleText(readFileSync(dir + f, 'utf8'))]));
    assert.ok(findSampleLeftovers(texts).length > 0, kit);
    // Every sample file is marked, so none can go live unread.
    assert.equal(config.sample, true, `${kit} event.config.ts is marked sample: true`);
    for (const [f, text] of Object.entries(texts)) assert.ok(findSampleLeftovers({ [f]: text }).some((x) => x.word === SAMPLE_FLAG), `${kit} ${f} is marked sample: true`);
  }
  assert.ok(SAMPLE_WORDS.length + SAMPLE_NAMES.length > 10);
});

// Copies made from version 1.0.0 hold an older sample, set in Riverbend, with promises of rooms, a ramp and a
// shuttle that no real event made. These fail if such a copy could deploy with them still on its pages.
test('the older Riverbend sample\'s venues, hotels and promises stop a deploy too', () => {
  const pages = {
    'content/pages/travel.md': 'We\'ve held a small block of rooms. Mention "Goldman bat mitzvah" when you book.\n\n- **The Riverbend Inn:** quiet, with a free breakfast. Book by April 15 for our rate.',
    'content/pages/what-to-expect.md': 'Congregation Beit Lev has a parking lot behind the building, with more parking on Willow Lane. The main entrance has a ramp.',
    'content/pages/gifts.md': 'A gift to the Riverbend Community Garden helps grow food for the pantry.',
    'content/pages/wedding-travel.md': 'Mention the "Park and Ellis wedding" when you book.\n\n- **The Riverbend Inn:** ten minutes from the Old Mill, with a free shuttle to and from the wedding.',
    'event.config.ts': configText({ placeLine: 'Riverbend', events: [{ place: 'The Old Mill at Riverbend', address: ['1 Mill Race Way', 'Riverbend'] }, { place: 'The Lantern Room', address: ['250 Harbor Street', 'Riverbend'] }] }),
  };
  const found = words(findSampleLeftovers(pages));
  for (const w of ['Riverbend Inn', 'Congregation Beit Lev', 'Riverbend Community Garden', 'The Old Mill at Riverbend', '1 Mill Race Way', '250 Harbor Street', 'Goldman bat mitzvah', 'Park and Ellis wedding', 'The Lantern Room', 'Riverbend']) assert.ok(found.includes(w), `${w}: ${found.join(', ')}`);
  // Each page is named on its own, so the hosts know which ones to read again.
  for (const f of ['content/pages/travel.md', 'content/pages/what-to-expect.md', 'content/pages/gifts.md', 'content/pages/wedding-travel.md']) assert.ok(describeLeftovers(findSampleLeftovers({ [f]: pages[f] })).includes(f), f);
  // A real event in a town called Riverbend, at a venue called The Lantern Room, isn't stopped by those alone.
  assert.deepEqual(findSampleLeftovers({ 'event.config.ts': configText({ placeLine: 'Riverbend', events: [{ place: 'The Lantern Room' }] }) }), []);
});

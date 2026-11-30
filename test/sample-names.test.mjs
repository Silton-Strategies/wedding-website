// The sample's people have names real families have too. These fail if a family whose daughter is Avery,
// whose parents are Dana and Chris, or one of whose couple is Jamie Park were stopped by the sample check,
// if an untouched sample could slip through, or if one Build variable could turn the whole check off. Two
// of the sample's full names, or one at the top of the home page, are its own people and do stop it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configText, describeLeftovers, findSampleLeftovers, visibleText, SAMPLE_FLAG, SAMPLE_NAMES } from '../scripts/sample-check.mjs';

const words = (found) => found.map((f) => f.word);

// Written the way these families would write their own sites, with none of the sample's places in them.
const real = {
  'event.config.ts': configText({
    siteName: 'Avery’s Bat Mitzvah',
    hosts: 'Dana and Chris',
    contact: 'Reach Dana or Chris by email.',
    hero: { name: 'Avery Rose Levin' },
    rsvp: { noteLabel: 'A note for Avery (optional)' },
    events: [{ title: 'Welcome dinner', place: 'Our own garden' }],
  }),
  'content/pages/about-avery.md': visibleText('---\ntitle: About Avery\n---\n\nAvery loves soccer.\n'),
};
const couple = {
  'event.config.ts': configText({ siteName: 'Jamie & Sam', hosts: 'Jamie and Sam', contact: 'Jamie or Sam', hero: { name: 'Jamie & Sam' } }),
  'content/pages/wedding.md': visibleText('---\ntitle: Our day\n---\n\nJamie Park and Sam Lee, with Robin Shaw officiating.\n'),
};

test('a real family with the sample\'s names passes the sample check', () => {
  assert.deepEqual(findSampleLeftovers(real), []);
  assert.deepEqual(findSampleLeftovers(couple), []);
});

test('the names are still reported alongside the sample\'s other leftovers, each saying an own name is fine', () => {
  const found = findSampleLeftovers({ ...real, 'content/pages/travel.md': visibleText('Stay at the Quillmere Wharf Hotel.') });
  const got = words(found);
  for (const w of ['Quillmere Wharf Hotel', 'Avery’s Bat Mitzvah', 'Dana and Chris', 'about-avery.md']) assert.ok(got.includes(w), `${w}: ${got}`);
  const theirs = findSampleLeftovers({ ...couple, 'content/pages/travel.md': visibleText('Stay at the Quillmere Wharf Hotel.') });
  assert.ok(words(theirs).includes('Jamie Park'), words(theirs).join(', '));
  found.push(...theirs.filter((f) => f.word === 'Jamie Park'));
  const said = describeLeftovers(found);
  assert.match(said, /"Jamie Park" in content\/pages\/wedding\.md\. If this is your own name, or your child's, that's fine: it stops counting by itself once the rest of this list is gone, so it needs no KEEP_SAMPLE_WORDS/);
  // The way past offered is for the place, never for a name, which needs no variable. The town's name is
  // the first sample word found in any sample place, so it is the example.
  assert.match(said, /KEEP_SAMPLE_WORDS="Quillmere"/);
  for (const name of SAMPLE_NAMES) assert.ok(!said.includes(`KEEP_SAMPLE_WORDS="${name}"`), name);
});

test('an untouched sample is still caught by its places and its sample: true lines alone', () => {
  const config = { sample: true, siteName: 'Avery’s Bat Mitzvah', placeLine: 'Quillmere', events: [{ place: '250 Quillmere Wharf' }] };
  const got = words(findSampleLeftovers({ 'event.config.ts': configText(config) }));
  for (const w of [SAMPLE_FLAG, 'Quillmere', '250 Quillmere Wharf', 'Avery’s Bat Mitzvah']) assert.ok(got.includes(w), `${w}: ${got}`);
  // A sample marked as such stops the deploy even with every word kept.
  assert.ok(words(findSampleLeftovers({ 'event.config.ts': configText({ sample: true }) })).includes(SAMPLE_FLAG));
});

test('KEEP_SAMPLE_WORDS=all keeps nothing but a word that happens to be "all"', () => {
  const texts = { 'event.config.ts': configText({ sample: true, placeLine: 'Quillmere' }) };
  assert.deepEqual(words(findSampleLeftovers(texts, { keep: ['all'] })).sort(), [SAMPLE_FLAG, 'Quillmere'].sort());
  assert.deepEqual(words(findSampleLeftovers(texts, { keep: ['ALL', ' all '] })).sort(), [SAMPLE_FLAG, 'Quillmere'].sort());
});

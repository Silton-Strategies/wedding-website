// The sample's people by their whole names. A real family may share one of them, but not two, and not the
// name at the top of the home page. These fail if a copy whose places were all replaced could still go live
// with the sample's couple or child named on it, or if one real person who shares a name were stopped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configText, describeLeftovers, findSampleLeftovers, visibleText } from '../scripts/sample-check.mjs';

const words = (found) => found.map((f) => f.word);

// A wedding copy with every sample place, phrase and sample: true line gone, but the couple left in.
const wedding = {
  'event.config.ts': configText({
    siteName: 'Jamie & Morgan',
    hosts: 'Jamie and Morgan',
    hero: { before: 'Together with their families', name: 'Jamie Park & Morgan Ellis', after: 'invite you' },
    events: [{ title: 'Ceremony', place: 'Our own garden' }],
  }),
  'content/pages/travel.md': visibleText('---\ntitle: Travel\n---\n\nStay with us.\n'),
};

test('two of the sample\'s full names stop the deploy by themselves, and the message offers a way to keep them', () => {
  const found = findSampleLeftovers(wedding);
  for (const w of ['Jamie Park', 'Morgan Ellis', 'Jamie & Morgan', 'Jamie and Morgan']) assert.ok(words(found).includes(w), `${w}: ${words(found)}`);
  const said = describeLeftovers(found);
  assert.match(said, /"Jamie Park" in event\.config\.ts\. It's one of the sample's made-up people, and with "Morgan Ellis" also still there the sample's people would still be on your site\./);
  assert.match(said, /KEEP_SAMPLE_WORDS="Jamie Park,Morgan Ellis"/);
  // Keeping both on purpose lets the copy through.
  assert.deepEqual(findSampleLeftovers(wedding, { keep: ['Jamie Park', ' morgan ellis'] }), []);
});

test('two full names on a page count too, wherever they are', () => {
  const texts = { 'event.config.ts': configText({ hero: { name: 'Sam Lee' } }), 'content/pages/story.md': visibleText('Jamie Park met Morgan Ellis at school.\n') };
  assert.deepEqual(words(findSampleLeftovers(texts)), ['Jamie Park', 'Morgan Ellis']);
});

test('a sample full name as the home page\'s name stops the deploy alone', () => {
  const texts = { 'event.config.ts': configText({ siteName: 'Our Simcha', hero: { name: 'Avery Rose Goldman' } }) };
  const found = findSampleLeftovers(texts);
  assert.deepEqual(words(found), ['Avery Rose Goldman']);
  assert.match(describeLeftovers(found), /It's one of the sample's made-up people, and as the name at the top of the home page the sample's people would still be on your site\..*KEEP_SAMPLE_WORDS="Avery Rose Goldman"/);
  assert.deepEqual(findSampleLeftovers(texts, { keep: ['Avery Rose Goldman'] }), []);
});

test('one full name anywhere but the home page\'s name passes, as a real person may share it', () => {
  const texts = { 'event.config.ts': configText({ hero: { name: 'Sam Lee & Robin Shaw' }, contact: 'Jamie Park' }), 'content/pages/party.md': visibleText('Music by Jamie Park.\n') };
  assert.deepEqual(findSampleLeftovers(texts), []);
});

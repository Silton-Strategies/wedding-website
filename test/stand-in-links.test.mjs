// The sample's gift and charity links point at example.com, which belongs to nobody, so a guest who taps one
// lands on an empty page. These fail if such a link stops counting as a sample leftover on its own, if a real
// address that only looks like it starts counting, or if the message offers KEEP_SAMPLE_WORDS for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSampleLeftovers, describeLeftovers, visibleText, configText } from '../scripts/sample-check.mjs';

const page = 'content/pages/gifts.md';
const found = (text) => findSampleLeftovers({ [page]: visibleText(text) });

test('a link to example.com, example.net or example.org counts on its own, with no other leftover', () => {
  for (const [text, word] of [
    ['[Give here](https://example.com/give)', 'example.com'],
    ['<a href="https://www.EXAMPLE.org">our charity</a>', 'example.org'],
    ['Our registry is at https://example.net:8080/x for now.', 'example.net'],
    ['See https://example.com.', 'example.com'],
  ]) {
    assert.deepEqual(found(text), [{ word, where: [page] }], text);
  }
});

test('a real address that only looks like a stand-in passes, and so does one inside a note to the hosts', () => {
  for (const text of [
    '[Give](https://example.community/)',
    '[Give](https://myexample.com/)',
    '[Give](https://example.com.au/)',
    '[Give](https://gifts.test/)',
    'Our gifts page is coming soon.\n<!-- Hosts: put your link here, not [this](https://example.com/give). -->',
  ]) {
    assert.deepEqual(found(text), [], text);
  }
});

test('a stand-in link alone never makes the sample\'s people count, and KEEP_SAMPLE_WORDS doesn\'t pass it', () => {
  // Dana and Chris are this family's own hosts here, so only the link may count.
  const own = { 'event.config.ts': configText({ hosts: 'Dana and Chris', contact: 'Dana or Chris' }), [page]: visibleText('Dana and Chris. [x](https://example.com/)') };
  assert.deepEqual(findSampleLeftovers(own), [{ word: 'example.com', where: [page] }]);
  assert.deepEqual(findSampleLeftovers({ [page]: '[x](https://example.com/)' }, { keep: ['example.com'] }), [{ word: 'example.com', where: [page] }]);
});

test('the message says to put in the real page, and offers no KEEP_SAMPLE_WORDS for the link', () => {
  const said = describeLeftovers(found('[Give here](https://example.com/give)'));
  assert.ok(said.includes(`A link to example.com in ${page}. It's a stand-in from the sample. Put in the real page, or take that line out`), said);
  assert.doesNotMatch(said, /KEEP_SAMPLE_WORDS/);
});

// KEEP_SAMPLE_WORDS as it arrives from Command Prompt or from a value pasted into Cloudflare's Build
// variables, quote marks and all. These fail if a host who kept a word on purpose still gets stopped on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configText, findSampleLeftovers } from '../scripts/sample-check.mjs';

const texts = { 'event.config.ts': configText({ placeLine: 'Quillmere', note: 'Brunch at the Ashby.' }) };
const left = (keep) => findSampleLeftovers(texts, { keep }).map((f) => f.word);

test('a kept word passes with straight or curly quote marks around it', () => {
  assert.ok(left([]).includes('Quillmere'));
  for (const keep of [['"Quillmere"'], ["'Quillmere'"], ['“Quillmere”'], ['‘Quillmere’'], [' "Quillmere" ']]) {
    assert.ok(!left(keep).includes('Quillmere'), JSON.stringify(keep));
  }
});

test('quote marks around a whole list come off its first and last words', () => {
  // set KEEP_SAMPLE_WORDS="Quillmere,Jamie Park" in Command Prompt, split at its comma.
  assert.ok(!left(['"Quillmere', 'Jamie Park"']).includes('Quillmere'));
  // A value of only quote marks keeps nothing.
  assert.ok(left(['""']).includes('Quillmere'));
});

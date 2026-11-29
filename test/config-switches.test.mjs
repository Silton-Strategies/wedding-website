// Switches in event.config.ts and in a page's settings, as hosts type them on GitHub's website. The config
// file tells hosts to change the words between the quotes, so public: 'false' is an easy slip, and words in
// quotes count as on. These fail if a quoted 'false' or 'no' gets past the check, which would show an
// invite-only event to everyone with the shared password, or the event's name on the sign-in page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pageSettingProblems, pageSwitchProblems, validateConfig } from '../src/lib/validate.ts';

const event = { slug: 'dinner', title: 'Dinner', place: 'Hall', date: '2030-05-04', time: '18:00' };
const config = (over = {}, eventOver = {}) => ({ kind: 'other', siteName: 'S', hosts: 'H', contact: 'C', placeLine: 'P', hero: { name: 'N' }, timeZone: 'America/New_York', rsvpBy: '2030-04-01', theme: 't', rsvp: {}, events: [{ ...event, ...eventOver }], ...over });
const check = (over, eventOver) => validateConfig(config(over, eventOver), ['t']);

test('plain true and false pass for every switch, and leaving one out is fine', () => {
  assert.deepEqual(check(), []);
  assert.deepEqual(check({ showNameOnDoor: true, siteNameLines: ['S', 'S'], rsvp: { askChildren: false } }, { public: true, openRsvp: true, livestream: false, maps: false }), []);
  assert.deepEqual(check({}, { privateAddress: true, maps: { google: 'https://maps.example.com/x' } }), []);
});

test('a switch in quote marks, or written as a word, stops the check with a message saying how to write it', () => {
  for (const [key, value] of [['public', 'false'], ['public', 'no'], ['openRsvp', 'false'], ['privateAddress', 'true'], ['livestream', 'false'], ['public', 0]]) {
    const problems = check({}, { [key]: value });
    const shown = typeof value === 'string' ? `'${value}'` : String(value);
    assert.ok(problems.includes(`event.config.ts: ${key} for "dinner" should be true or false with no quote marks, not ${shown}. Written that way, it counts as on.`), `${key}: ${JSON.stringify(value)}\n${problems.join('\n')}`);
  }
  assert.ok(check({ showNameOnDoor: 'false' }).includes("event.config.ts: showNameOnDoor should be true or false with no quote marks, not 'false'. Written that way, it counts as on."));
  assert.ok(check({ rsvp: { askChildren: 'no' } }).includes("event.config.ts: askChildren in rsvp should be true or false with no quote marks, not 'no'. Written that way, it counts as on."));
});

test('maps takes false or a block of links, and a quoted false is caught', () => {
  for (const value of ['false', true, 'https://maps.example.com/x', ['https://maps.example.com/x']]) {
    const problems = check({}, { maps: value });
    assert.ok(problems.some((p) => p.startsWith('event.config.ts: maps for "dinner" should be false with no quote marks, to leave out the map links, or a block like')), `${JSON.stringify(value)}\n${problems.join('\n')}`);
  }
});

test('livestream: in a page\'s settings must be true or false, as the page\'s settings write them', () => {
  for (const fine of ['livestream: true', 'livestream: false', 'livestream: false  # no link yet', 'livestream:', 'livestream: True', 'title: Watch']) {
    assert.deepEqual(pageSwitchProblems('watch', `title: Watch\n${fine}`), [], fine);
  }
  for (const [line, shown] of [["livestream: 'false'", "'false'"], ['livestream: "false"', '"false"'], ['livestream: no', 'no'], ['livestream: off', 'off'], ['livestream: yes', 'yes']]) {
    assert.deepEqual(pageSwitchProblems('watch', `title: Watch\n${line}\r`), [`content/pages/watch.md: livestream: should be true or false with no quote marks, not ${shown}. Written that way, it counts as on.`], line);
  }
  // The check before the build reads both kinds of typing mistake in one call.
  assert.equal(pageSettingProblems('watch', "title: Q&A: the basics\nlivestream: 'no'").length, 2);
});

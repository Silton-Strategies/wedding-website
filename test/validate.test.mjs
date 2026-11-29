// Checks for the event.config.ts rules that a typo would otherwise only show as a broken page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig, localTimeExists } from '../src/lib/validate.ts';
import config from '../event.config.ts';

const withEvent = (change) => ({ ...config, events: config.events.map((e, i) => (i === 0 ? { ...e, ...change } : e)) });
const themes = [config.theme];

test('the shipped config has no problems', () => {
  assert.deepEqual(validateConfig(config, themes), []);
});

test('a month 13 or a February 30 is reported, not thrown', () => {
  for (const date of ['2027-13-01', '2027-02-30']) {
    const problems = validateConfig(withEvent({ date }), themes);
    assert.ok(problems.some((p) => /should be a real date/.test(p)), `${date} should be reported`);
  }
});

test('a time skipped when the clocks spring forward does not exist', () => {
  assert.equal(localTimeExists('2027-03-14', '02:30', 'America/New_York'), false);
  assert.equal(localTimeExists('2027-03-14', '03:30', 'America/New_York'), true);
  assert.equal(localTimeExists('2027-03-28', '01:30', 'Europe/London'), false);
  assert.equal(localTimeExists('2027-11-07', '01:30', 'America/New_York'), true);
});

test('openRsvp needs a public event, and only one event may have it', () => {
  const notPublic = validateConfig(withEvent({ public: false, openRsvp: true }), themes);
  assert.ok(notPublic.some((p) => /openRsvp/.test(p)));
  const two = { ...config, events: config.events.map((e) => ({ ...e, public: true, openRsvp: true })) };
  if (config.events.length > 1) assert.ok(validateConfig(two, themes).some((p) => /only one event/.test(p)));
});

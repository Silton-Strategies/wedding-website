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

test('a time typed on the 12-hour clock gets the same time on the 24-hour clock, and other mistakes get the plain message', () => {
  for (const [time, said] of [['6:30 PM', '6:30 PM is 18:30'], ['7pm', '7pm is 19:00'], ['12:15 a.m.', '12:15 a.m. is 00:15'], ['12 PM', '12 PM is 12:00'], ['9.45am', '9.45am is 09:45']]) {
    const problems = validateConfig(withEvent({ time }), themes);
    assert.ok(problems.some((p) => p.includes(`should look like 18:30. Use the 24-hour clock: ${said}.`)), `${time}\n${problems.join('\n')}`);
  }
  const end = validateConfig(withEvent({ endTime: '9:00 PM' }), themes);
  assert.ok(end.some((p) => p.includes('should look like 21:00. Use the 24-hour clock: 9:00 PM is 21:00.')), end.join('\n'));
  for (const time of ['evening', '13 PM', '25:00']) {
    const problems = validateConfig(withEvent({ time }), themes);
    assert.ok(problems.some((p) => /should look like 18:30\.$/.test(p)), `${time}\n${problems.join('\n')}`);
  }
});

test('two events with one slug and a reply date after them are each said once', () => {
  const [first] = config.events;
  const twin = { ...first, date: '2027-01-01' };
  const problems = validateConfig({ ...config, rsvpBy: '2027-02-01', events: [{ ...twin }, { ...twin }] }, themes);
  assert.equal(problems.filter((p) => p.includes('rsvpBy is after')).length, 1, problems.join('\n'));
  assert.equal(problems.filter((p) => p.includes('two events use the slug')).length, 1, problems.join('\n'));
});

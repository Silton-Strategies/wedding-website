// Guards for event and admin times on the nights the clocks change. A time in the hour skipped when the
// clocks go forward used to move back an hour in New York but forward in Jerusalem and Sydney, so the same
// typed time meant different moments by zone. Each check fails if one zone answers differently again.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { toUtc, eventSpan } = await import('../src/lib/calendar.ts');
const { utcFromLocal } = await import('../src/lib/admin.ts');

// Each zone's skipped hour, and the UTC moment that 02:30 there moves forward to, which reads 03:30.
const skipped = [
  ['America/New_York', '2027-03-14', '2027-03-14T07:30:00.000Z'],
  ['America/Chicago', '2027-03-14', '2027-03-14T08:30:00.000Z'],
  ['Asia/Jerusalem', '2027-03-26', '2027-03-26T00:30:00.000Z'],
  ['Australia/Sydney', '2027-10-03', '2027-10-02T16:30:00.000Z'],
];

test('a time in the skipped hour moves forward in every zone', () => {
  for (const [zone, day, utc] of skipped) {
    assert.equal(toUtc(day, '02:30', zone).toISOString(), utc, zone);
    assert.equal(utcFromLocal(`${day}T02:30`, zone), utc.slice(0, 19).replace('T', ' '), zone);
  }
  // Moving forward keeps an event's order: one at 02:30 still starts after one at 01:30 that night.
  const { start, end } = eventSpan({ date: '2027-03-14', time: '01:30', endTime: '02:30' }, 'America/New_York');
  assert.equal(end.getTime() - start.getTime(), 3600_000);
});

test('a time that happens twice when the clocks go back is the first one, in every zone', () => {
  assert.equal(toUtc('2027-11-07', '01:30', 'America/New_York').toISOString(), '2027-11-07T05:30:00.000Z');
  assert.equal(toUtc('2027-10-31', '01:30', 'Europe/London').toISOString(), '2027-10-31T00:30:00.000Z');
  assert.equal(toUtc('2027-04-04', '02:30', 'Australia/Sydney').toISOString(), '2027-04-03T15:30:00.000Z');
  assert.equal(utcFromLocal('2027-10-31T01:30', 'Europe/London'), '2027-10-31 00:30:00');
});

test('ordinary times are unchanged', () => {
  assert.equal(toUtc('2027-05-15', '10:00', 'America/Chicago').toISOString(), '2027-05-15T15:00:00.000Z');
  assert.equal(toUtc('2027-01-15', '18:00', 'Asia/Jerusalem').toISOString(), '2027-01-15T16:00:00.000Z');
  assert.equal(utcFromLocal('2027-07-01T09:30:15', 'Europe/London'), '2027-07-01 08:30:15');
});

// The rules behind the build's config check and the calendar file: how wrangler.jsonc and a page's
// for: setting are read, which event slugs are refused, and calendar times on the nights clocks change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../event.config.ts';

const { parseJsonc, readPageFor, validateConfig, RESERVED_SLUGS } = await import('../src/lib/validate.ts');
const { eventSpan } = await import('../src/lib/calendar.ts');
const { sheetColumns } = await import('../src/lib/admin.ts');

const themes = [config.theme];
const withEvents = (events, more = {}) => ({ ...config, rsvpBy: '2027-01-01', events, ...more });
const event = (more) => ({ slug: 'party', title: 'Party', date: '2027-05-15', time: '19:00', place: 'The Hall', ...more });

test('wrangler.jsonc comments and trailing commas are read the way Wrangler reads them', () => {
  const w = parseJsonc(`{
    "name": "spring", // the site
    /* "database_id": "old", */
    "routes": ["https://event.example.com/*"],
    "d1_databases": [{ "binding": "DB", // "database_id": "commented",
    },],
  }`);
  assert.equal(w.name, 'spring');
  assert.deepEqual(w.routes, ['https://event.example.com/*']);
  assert.deepEqual(w.d1_databases, [{ binding: 'DB' }]);
});

test('a page for: setting is read in every YAML list style', () => {
  assert.deepEqual(readPageFor('title: Travel\nfor:\n  - party\n  - service\nlabel: Travel'), ['party', 'service']);
  assert.deepEqual(readPageFor('for:\n- "party"'), ['party']);
  assert.deepEqual(readPageFor('for: [party, "service"]'), ['party', 'service']);
  assert.equal(readPageFor('for: party'), 'party');
  assert.equal(readPageFor('title: Travel'), undefined);
  // An empty for: never borrows the next setting as an event.
  assert.deepEqual(readPageFor('for:\nlabel: Travel'), []);
  assert.deepEqual(validateConfig(withEvents([event()], { guide: undefined }), themes, [{ slug: 'travel', for: readPageFor('for:\n  - party') }]), []);
});

test('event slugs that clash with a sheet column or an admin download are refused', () => {
  for (const slug of ['email', 'group', 'status', 'children', 'household-id', 'family-size', 'households', 'open']) {
    const problems = validateConfig(withEvents([event({ slug })]), themes);
    assert.ok(problems.some((p) => p.includes(`"${slug}" is already used`)), `${slug}: ${problems.join(' ')}`);
  }
  assert.deepEqual(validateConfig(withEvents([event({ slug: 'open-house' })]), themes), []);
});

test('every column the guest list sheet reads is reserved', () => {
  const events = new Set(config.events.map((e) => e.slug.replace(/-/g, '_')));
  for (const col of sheetColumns().filter((c) => !events.has(c))) assert.ok(RESERVED_SLUGS.includes(col), col);
});

test('an overnight event ends at the right hour on the night the clocks change', () => {
  const zone = 'America/Chicago';
  // Spring forward: 10 PM to 3 AM lasts four hours, not five.
  const spring = eventSpan({ date: '2027-03-13', time: '22:00', endTime: '03:00' }, zone);
  assert.equal(spring.start.toISOString(), '2027-03-14T04:00:00.000Z');
  assert.equal(spring.end.toISOString(), '2027-03-14T08:00:00.000Z');
  // Fall back: 8 PM to 2:30 AM lasts seven and a half hours.
  const fall = eventSpan({ date: '2027-11-06', time: '20:00', endTime: '02:30' }, zone);
  assert.equal(fall.end.toISOString(), '2027-11-07T08:30:00.000Z');
  // An ordinary evening and an event with no end time.
  assert.equal(eventSpan({ date: '2027-05-15', time: '19:00', endTime: '23:00' }, zone).end.toISOString(), '2027-05-16T04:00:00.000Z');
  assert.equal(eventSpan({ date: '2027-05-15', time: '19:00' }, zone).end.toISOString(), '2027-05-16T02:00:00.000Z');
});

test('an end time that never happens because the clocks change is refused', () => {
  const zone = { timeZone: 'America/Chicago', rsvpBy: '2027-03-01' };
  const problems = validateConfig(withEvents([event({ date: '2027-03-13', time: '22:00', endTime: '02:30' })], zone), themes);
  assert.ok(problems.some((p) => p.includes('endTime 02:30 on 2027-03-14')), problems.join(' '));
  assert.deepEqual(validateConfig(withEvents([event({ date: '2027-03-13', time: '22:00', endTime: '03:00' })], zone), themes), []);
});

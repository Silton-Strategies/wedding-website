// A time zone like EST or UTC stays on the same hours all year, so in the months when the event's own clocks
// change, every time in guests' calendar invites would be an hour off, while the site itself shows the times
// as typed. These fail if such a name gets past the checks again, or if a real place's zone stops passing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../event.config.ts';
import { validateConfig } from '../src/lib/validate.ts';

/** This site's own settings with another time zone, and what the checks say about the time zone. */
const zoneProblems = (timeZone) => validateConfig({ ...config, timeZone }, ['any-theme']).filter((p) => p.includes('timeZone'));

test('an abbreviation or a fixed offset is refused, with the zone of a city to use instead', () => {
  const meant = { EST: 'America/New_York', est: 'America/New_York', MST: 'America/Denver', HST: 'Pacific/Honolulu', PST: 'America/Los_Angeles', GMT: 'Europe/London' };
  for (const [zone, city] of Object.entries(meant)) {
    const [problem] = zoneProblems(zone);
    assert.ok(problem, zone);
    assert.ok(problem.includes(`timeZone "${zone}" is`), problem);
    assert.ok(problem.includes(`Use one like "${city}"`), problem);
  }
  for (const zone of ['UTC', 'Etc/UTC', 'Etc/GMT+5', '+05:00']) {
    const [problem] = zoneProblems(zone);
    assert.ok(problem?.includes(`timeZone "${zone}" is a fixed offset`), `${zone}: ${problem}`);
    assert.match(problem, /guests' calendars would show the event's times an hour off/);
  }
  // An old name for a real place's zone is pointed to its current name.
  assert.match(zoneProblems('Japan')[0] ?? '', /Use one like "Asia\/Tokyo"/);
});

test('a real place\'s zone passes, and a name that isn\'t a zone at all keeps its own message', () => {
  for (const zone of ['America/New_York', 'America/Phoenix', 'Asia/Kolkata', 'Asia/Jerusalem', 'Australia/Lord_Howe', 'US/Eastern']) {
    assert.deepEqual(zoneProblems(zone), [], zone);
  }
  assert.deepEqual(zoneProblems('US Eastern'), ['event.config.ts: timeZone "US Eastern" isn\'t a time zone. Use one like "America/New_York".']);
});

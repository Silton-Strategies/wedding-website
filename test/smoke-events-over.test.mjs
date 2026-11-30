// Once every event a reply is for is over, the site shows no reply form, so npm run smoke skips that reply
// step with a line saying why, instead of failing on a site that works. These fail if the step still sends a
// reply after the events, or skips one before them. A stand-in for the site answers every request, so
// nothing reaches the network, and the clock is moved with TEST_NOW.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { GUEST, ADMIN } from './support/passwords.mjs';

let home;
let site;
let stand;

// A made-up event with a public service that takes shared-password replies and an invite-only party, so this
// runs the same in a host's copy, whatever its own events.
const events = [
  { slug: 'service', title: 'Morning Service', date: '2027-05-15', time: '10:00', place: 'Elm Town Hall', public: true, openRsvp: true },
  { slug: 'party', title: 'Evening Party', date: '2027-05-16', time: '18:00', place: 'Elm Town Boathouse' },
];

before(() => {
  home = mkdtempSync(join(tmpdir(), 'smoke-events-over-'));
  site = copySite(join(home, 'site'));
  writeFileSync(join(site, 'event.config.ts'), `export default ${JSON.stringify({ siteName: 'Riley’s Party', hero: { name: 'Riley Lake' }, hosts: 'Sam and Lee', contact: 'Sam', placeLine: 'Elm Town', timeZone: 'America/Chicago', rsvpBy: '2027-04-15', events })};\n`);
  // Each request is printed, and answered with just enough for the script to go on to its next step.
  const summary = { counts: events.map((e) => ({ slug: e.slug, invited: 0, yesAdults: 0, yesKids: 0, yesPlaces: 0, no: 0 })), open: [], households: [], openCount: { replies: 0 } };
  stand = join(home, 'stand-in.mjs');
  writeFileSync(stand, `globalThis.fetch = async (url, o = {}) => {
  const path = new URL(url).pathname;
  console.log('REQUEST ' + (o.method ?? 'GET') + ' ' + path + ' ' + (o.body ? String(o.body) : ''));
  if (path === '/admin/api/summary') return new Response(${JSON.stringify(JSON.stringify(summary))});
  if (path === '/admin/api/import-test') return new Response('{"links":[{"url":"http://localhost:8787/invitation/made-up-code/"}],"removed":0}');
  return new Response('');
};
`);
});
after(() => rmSync(home, { recursive: true, force: true }));

const smoke = (now) => spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './test/support/register.mjs', '--import', pathToFileURL(stand).href, join(site, 'scripts/smoke.mjs')], {
  cwd: site,
  encoding: 'utf8',
  env: cleanEnv({ BASE: 'http://localhost:8787', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN, TEST_NOW: now }),
});
const posts = (out, test) => out.split('\n').filter((l) => l.startsWith('REQUEST POST /rsvp/') && test.test(l));

test('before the events, npm run smoke sends both replies and skips neither', () => {
  const r = smoke('2027-05-10T17:00:00Z');
  // The stand-in answers too little for the checks to pass, but the script runs to its end.
  assert.match(r.stdout, /check\(s\) failed|All checks passed/, r.stderr);
  assert.doesNotMatch(r.stdout, /^skip /m);
  assert.equal(posts(r.stdout, /Smoke\+Test\+Guest/).length, 1, r.stdout);
  assert.ok(posts(r.stdout, /by=TEST-/).length >= 1, r.stdout);
});

test('after the shared-password event, only that reply is skipped, and the household still replies', () => {
  // The service is on May 15 in Chicago, and this is May 16 there.
  const r = smoke('2027-05-16T17:00:00Z');
  assert.match(r.stdout, /^skip the shared-password reply, because Morning Service on 2027-05-15 is over, and the site takes no replies then$/m);
  assert.doesNotMatch(r.stdout, /^skip the household reply/m);
  assert.equal(posts(r.stdout, /Smoke\+Test\+Guest/).length, 0, r.stdout);
  assert.ok(posts(r.stdout, /by=TEST-/).length >= 1, r.stdout);
  assert.doesNotMatch(r.stdout, /the admin sees the shared-password reply/);
});

test('after every event, both reply steps are skipped and the rest of the checks and the cleanup still run', () => {
  // Late on May 16 in Chicago is already May 17 in UTC, so the day is read where the events are.
  const evening = smoke('2027-05-17T03:00:00Z');
  assert.doesNotMatch(evening.stdout, /^skip the household reply/m);
  const r = smoke('2027-06-15T17:00:00Z');
  assert.match(r.stdout, /^skip the shared-password reply, because Morning Service on 2027-05-15 is over/m);
  assert.match(r.stdout, /^skip the household reply, because every event it needs, the last on 2027-05-16, is over, and the site takes no replies then$/m);
  assert.deepEqual(posts(r.stdout, /Smoke\+Test\+Guest|by=TEST-/), [], r.stdout);
  assert.doesNotMatch(r.stdout, /includes the reply|the confirmation lists who is coming/);
  assert.match(r.stdout, /the admin count for Evening Party is unchanged/);
  // The test household is still made, checked and removed.
  assert.match(r.stdout, /REQUEST POST \/admin\/api\/import-test/);
  assert.match(r.stdout, /REQUEST DELETE \/admin\/api\/household\/TEST-/);
  assert.doesNotMatch(r.stdout, /REQUEST DELETE \/admin\/api\/open\//);
  assert.match(r.stdout, /the test reply is removed/);
});

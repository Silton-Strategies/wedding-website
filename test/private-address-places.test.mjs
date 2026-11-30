// An event with privateAddress: true keeps its address on the admin Settings page. These fail if that
// address could still reach guests or the repository another way: typed as the event's place, as the words of
// a map link in its note, or left in a comment in event.config.ts, or if a venue's own name were stopped.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import config from '../event.config.ts';
import { configWarnings, holdsStreetAddress, privatePlaceLeft } from '../src/lib/validate.ts';
import { copySite, cleanEnv } from './support/site-copy.mjs';

const home = { slug: 'supper', title: 'Supper', date: '2027-05-14', time: '18:30', place: 'At our home', privateAddress: true };

test('a street address typed as a private event\'s place is named, and a venue\'s name is not', () => {
  for (const place of ['88 Hidden Lane, Millbrook', '88 Hidden Lane', '12B rue des Lilas', '7, Avenida Central']) {
    assert.ok(privatePlaceLeft({ ...home, place }), place);
    assert.match(configWarnings({ events: [{ ...home, place }] }).join('\n'), /its place \('.*'\) looks like a street address/, place);
  }
  for (const place of ['At our home', 'The Adler home', 'Grandma’s house', 'Our garden']) assert.equal(privatePlaceLeft({ ...home, place }), false, place);
  // A public venue's place is its own business, even one with a number.
  assert.equal(privatePlaceLeft({ ...home, privateAddress: false, place: '88 Hidden Lane' }), false);
});

test('a map link to the home in a private event\'s note is named, whatever its letters', () => {
  for (const link of ['https://maps.google.com/?q=14+laurel+lane,+millbrook', 'https://www.google.com/maps/place/14+Laurel+Lane/', 'https://maps.apple.com/?address=14%20Laurel%20Lane', 'https://www.openstreetmap.org/search?query=14-laurel-lane']) {
    assert.ok(holdsStreetAddress(`Directions: ${link}`), link);
    assert.match(configWarnings({ events: [{ ...home, note: `Directions: ${link}` }] }).join('\n'), /looks like it holds a street address/, link);
  }
  assert.equal(holdsStreetAddress('Arrive 15 minutes early. https://example.com/rsvp?step=2'), false);
});

let dir;
let root;
before(() => {
  root = mkdtempSync(join(tmpdir(), 'private-address-places-'));
  dir = copySite(join(root, 'site'));
});
after(() => rmSync(root, { recursive: true, force: true }));

const write = (source) => writeFileSync(join(dir, 'event.config.ts'), source);
const check = (...args) => spawnSync(process.execPath, [join(dir, 'scripts/check-config.mjs'), '--test-without-sample-check', ...args], { cwd: dir, encoding: 'utf8', env: cleanEnv({ REPO_PRIVATE_CONFIRMED: '1', DEPLOY_OUTSIDE_MAIN: '1' }) });
const withEvent = (first, comment = '') => {
  // Only the first event is private, whichever kit's sample or host's events this copy holds.
  const events = config.events.map((e, i) => (i === 0 ? { ...e, public: undefined, openRsvp: undefined, address: undefined, ...first } : { ...e, privateAddress: undefined }));
  return `export default {\n${comment}  ...${JSON.stringify({ ...config, events })},\n};\n`;
};

test('a deploy stops on a street address as a private event\'s place, and a plain check warns', () => {
  write(withEvent({ privateAddress: true, place: '88 Hidden Lane, Quiet Town' }));
  const said = /has privateAddress: true, but its place \('88 Hidden Lane, Quiet Town'\) looks like a street address/;
  const deploy = check('--deploy');
  assert.equal(deploy.status, 1, deploy.stdout + deploy.stderr);
  assert.match(deploy.stderr.slice(deploy.stderr.indexOf('to fix:')), said);
  const plain = check();
  assert.equal(plain.status, 0, plain.stdout + plain.stderr);
  assert.match(plain.stdout + plain.stderr, said);
});

test('a deploy stops on a map link to the home in a private event\'s note, and a plain check warns', () => {
  write(withEvent({ privateAddress: true, place: 'At our home', note: 'Directions: https://maps.google.com/?q=14+laurel+lane,+quiet+town' }));
  const said = /the note for the event "[^"]+" looks like it holds a street address/;
  const deploy = check('--deploy');
  assert.equal(deploy.status, 1, deploy.stdout + deploy.stderr);
  assert.match(deploy.stderr.slice(deploy.stderr.indexOf('to fix:')), said);
  // Said once, as a stop, not also as a warning.
  assert.equal((deploy.stdout + deploy.stderr).match(new RegExp(said.source, 'g')).length, 1, deploy.stdout + deploy.stderr);
  const plain = check();
  assert.equal(plain.status, 0, plain.stdout + plain.stderr);
  assert.match(plain.stdout + plain.stderr, said);
});

test('an address line turned off with // stops a deploy while an event has privateAddress: true', () => {
  write(withEvent({ privateAddress: true, place: 'At our home' }, "  // address: ['12 Example Lane', 'Quiet Town'],\n"));
  const said = /event\.config\.ts, line 2, has what looks like a street address in a comment/;
  const deploy = check('--deploy');
  assert.equal(deploy.status, 1, deploy.stdout + deploy.stderr);
  assert.match(deploy.stderr.slice(deploy.stderr.indexOf('to fix:')), said);
  assert.match(check().stdout + check().stderr, said);
  // A street address in another comment only warns, since it may be a venue's.
  write(withEvent({ privateAddress: true, place: 'At our home' }, '  // Parking is free at 40 Market Street.\n'));
  const other = check('--deploy');
  assert.doesNotMatch(other.stderr.slice(other.stderr.indexOf('to fix:')), /in a comment/);
  assert.match(other.stdout + other.stderr, /line 2, has what looks like a street address in a comment/);
  // A // inside a web address in quote marks isn't a comment.
  write(withEvent({ privateAddress: true, place: 'At our home', note: 'Parking: https://example.com/40-market-street' }));
  assert.doesNotMatch(check().stdout + check().stderr, /in a comment/);
  // With no private event, comments are the hosts' own business.
  write(withEvent({ privateAddress: undefined, place: 'The Lakeside Hall' }, "  // address: ['12 Example Lane', 'Quiet Town'],\n"));
  assert.doesNotMatch(check().stdout + check().stderr, /in a comment/);
});

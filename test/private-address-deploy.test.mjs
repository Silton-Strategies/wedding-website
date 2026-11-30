// An event with privateAddress: true never shows the address typed beside it, but that address is in the
// repository for good once it is committed. These fail if a deploy could go on with one there, or if a plain
// check or build, run while the hosts are still working on their copy, stopped on it instead of warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import config from '../event.config.ts';
import { copySite, cleanEnv } from './support/site-copy.mjs';

let home;
let dir;
before(() => {
  home = mkdtempSync(join(tmpdir(), 'private-address-deploy-'));
  dir = copySite(join(home, 'site'));
  const events = config.events.map((e, i) => (i === 0 ? { ...e, privateAddress: true, public: undefined, openRsvp: undefined, address: ['12 Example Lane', 'Quiet Town'] } : e));
  writeFileSync(join(dir, 'event.config.ts'), `export default ${JSON.stringify({ ...config, events })};\n`);
});
after(() => rmSync(home, { recursive: true, force: true }));

const check = (...args) => spawnSync(process.execPath, [join(dir, 'scripts/check-config.mjs'), '--test-without-sample-check', ...args], { cwd: dir, encoding: 'utf8', env: cleanEnv({ REPO_PRIVATE_CONFIRMED: '1', DEPLOY_OUTSIDE_MAIN: '1' }) });
const said = /has privateAddress: true and also an address\. The site never shows that address/;

test('a deploy stops while an event with privateAddress: true still has an address typed in event.config.ts', () => {
  const r = check('--deploy');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const stops = r.stderr.slice(r.stderr.indexOf('to fix:'));
  assert.ok(r.stderr.includes('to fix:'), r.stderr);
  assert.match(stops, said);
  // Said once, as a stop, not also as a warning.
  assert.equal((r.stdout + r.stderr).match(new RegExp(said.source, 'g')).length, 1, r.stdout + r.stderr);
});

test('a plain check only warns about it', () => {
  const r = check();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, said);
});

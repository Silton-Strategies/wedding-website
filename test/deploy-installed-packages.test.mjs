// `npm run deploy` builds with the packages already in node_modules, while Cloudflare installs them afresh
// from package-lock.json. These fail if a deploy from a computer could publish the old packages after a pull
// brought in an update to package-lock.json, like a security fix, while every check passed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copySite, cleanEnv } from './support/site-copy.mjs';

let home;
let dir;
let lock;
before(() => {
  home = mkdtempSync(join(tmpdir(), 'deploy-packages-'));
  dir = copySite(join(home, 'site'));
  lock = readFileSync(join(dir, 'package-lock.json'), 'utf8');
});
after(() => rmSync(home, { recursive: true, force: true }));

const deploy = () => spawnSync(process.execPath, [join(dir, 'scripts/check-config.mjs'), '--deploy', '--test-without-sample-check'], { cwd: dir, encoding: 'utf8', env: cleanEnv({ REPO_PRIVATE_CONFIRMED: '1', DEPLOY_OUTSIDE_MAIN: '1' }) });
const stop = /the packages installed in this folder don't match package-lock\.json/;
const withLock = (change) => {
  const parsed = JSON.parse(lock);
  change(parsed.packages);
  writeFileSync(join(dir, 'package-lock.json'), JSON.stringify(parsed, null, 2));
};

test('a deploy stops when package-lock.json asks for another version than node_modules holds', () => {
  withLock((p) => (p['node_modules/astro'].version = '7.4.99'));
  const r = deploy();
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, stop);
  assert.match(r.stderr, /built with astro \d+\.\d+\.\d+, where package-lock\.json asks for 7\.4\.99/);
  assert.match(r.stderr, /Run npm ci, then deploy again\./);
});

test('a package package-lock.json needs that isn\'t installed stops it too, and one for another system doesn\'t', () => {
  withLock((p) => (p['node_modules/@example/needed'] = { version: '1.0.0' }));
  assert.match(deploy().stderr, /built with @example\/needed missing/);
  withLock((p) => (p['node_modules/@example/other-system'] = { version: '1.0.0', optional: true, os: ['win32'] }));
  assert.doesNotMatch(deploy().stderr, stop);
});

test('a folder whose packages match package-lock.json goes on', () => {
  writeFileSync(join(dir, 'package-lock.json'), lock);
  assert.doesNotMatch(deploy().stderr, stop);
});

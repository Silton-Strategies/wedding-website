// `npm run deploy` runs the kit's own tests with every variable the host typed for the deploy check still set,
// like DEPLOY_FROM_COMPUTER=1 on an event day when Cloudflare's builds are down. These fail if one of those
// variables reaches the tests, which would then fail on the stop it passes, so the deploy it was made for
// could never publish.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { deployWaivers, DEPLOY_CHECK_VARIABLE } from '../scripts/waivers.mjs';
import { siteRoot } from './support/site-copy.mjs';

test('every variable a deploy stop offers as its way past is one the tests leave out', () => {
  const offered = new Set();
  for (const f of readdirSync(join(siteRoot, 'scripts')).filter((n) => n.endsWith('.mjs'))) {
    const source = readFileSync(join(siteRoot, 'scripts', f), 'utf8');
    for (const m of source.matchAll(/process\.env\.([A-Z][A-Z0-9_]+) === '1'/g)) offered.add(m[1]);
    for (const m of source.matchAll(/const allow = '([A-Z][A-Z0-9_]+)'/g)) offered.add(m[1]);
  }
  // Node's own proxy switch is the computer's network setting, not a way past a check.
  offered.delete('NODE_USE_ENV_PROXY');
  // A host may delete the guides from their copy, so only the ones still there are read.
  for (const doc of ['guides/01-setup.md', 'START-HERE.md'].filter((d) => existsSync(join(siteRoot, d)))) {
    for (const m of readFileSync(join(siteRoot, doc), 'utf8').matchAll(/\b([A-Z][A-Z0-9_]{3,})=(?:1|"[^"]*")[ &]/g)) offered.add(m[1]);
  }
  assert.ok(offered.has('DEPLOY_FROM_COMPUTER') && offered.has('EXISTING_NAME_CONFIRMED'), [...offered].join(', '));
  for (const k of offered) assert.match(k, DEPLOY_CHECK_VARIABLE, `${k} is read by a deploy check, so the tests must leave it out (scripts/waivers.mjs)`);
  // Windows reads a variable's name in any case.
  assert.match('deploy_from_computer', DEPLOY_CHECK_VARIABLE);
});

test('the deploy checks\' own tests pass with every way past a stop set, as npm run deploy runs them', { timeout: 300_000 }, async () => {
  const waivers = Object.fromEntries(Object.keys(deployWaivers('live')).map((k) => [k, k === 'KEEP_SAMPLE_WORDS' ? 'Quillmere' : '1']));
  // A nested run that inherits these would report into this one instead of running on its own.
  const env = Object.fromEntries(Object.entries({ ...process.env, ...waivers }).filter(([k]) => !/^(NODE_TEST_CONTEXT|NODE_OPTIONS)$/.test(k)));
  const files = ['computer-deploy-checks', 'first-deploy-name', 'deploy-check-messages', 'deploy-match-github', 'private-address-deploy'].map((f) => join('test', `${f}.test.mjs`));
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './test/support/register.mjs', '--test', '--test-reporter=tap', ...files], { cwd: siteRoot, env });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  const code = await new Promise((done) => child.on('close', done));
  assert.equal(code, 0, out.split('\n').filter((l) => /^\s*not ok|AssertionError|Error:/.test(l)).slice(0, 20).join('\n') || out.slice(-4000));
  assert.match(out, /# fail 0/);
});

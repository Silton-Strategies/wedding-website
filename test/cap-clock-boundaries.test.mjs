// The caps on tries count by ten-minute block and by UTC day, and the deploy runs these tests on a host's
// copy on any machine, at any moment. A slow machine can be partway through a test when a block or a day
// turns over, and a test that counted on the clock staying in one block would then fail with nothing wrong
// and stop the deploy. This runs the cap tests with a clock that turns over a block every 60 milliseconds,
// and fails if any of them counts on the real clock again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cleanEnv, siteRoot } from './support/site-copy.mjs';

const racing = ['--disable-warning=ExperimentalWarning', '--import', './test/support/register.mjs', '--import', './test/support/racing-clock.mjs'];
const run = (args) => {
  const r = spawnSync(process.execPath, [...racing, ...args], { cwd: siteRoot, env: cleanEnv(), encoding: 'utf8', timeout: 300_000 });
  return { code: r.status, stdout: r.stdout, out: `${r.stdout}${r.stderr}` };
};

test('the racing clock turns over a ten-minute block within a tenth of a second', () => {
  const block = 'new Date(Date.now()).toISOString().slice(0, 15)';
  const r = run(['--input-type=module', '-e', `const a = ${block}; await new Promise((done) => setTimeout(done, 100)); console.log(a === ${block} ? 'same block' : 'new block');`]);
  assert.equal(r.code, 0, r.out);
  // Only what the script printed is compared, since Node may add a warning of its own on stderr.
  assert.equal(r.stdout.trim(), 'new block', `the clock didn't move on, so the run below proves nothing:\n${r.out}`);
});

test('the cap tests pass while ten-minute blocks and days keep turning over', () => {
  // Every test file that holds its clock still for the caps' sake.
  const held = ['auth', 'sign-in', 'sign-in-writes', 'rsvp-guest-pages', 'shared-password', 'link-miss-caps', 'shared-ipv4-sign-ins'].map((f) => `test/${f}.test.mjs`);
  const r = run(['--test', '--test-reporter=spec', ...held]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /ℹ fail 0\b/, r.out);
  assert.doesNotMatch(r.out, /ℹ pass 0\b/, r.out);
});

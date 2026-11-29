// A host who deploys from their own computer runs every test there, often on a work laptop whose Git
// settings sign each commit with a key that waits for approval, or run a company hook before each commit.
// Several tests make commits of their own in throwaway folders. This fails if those settings can reach the
// tests again (support/register.mjs), which would stop `npm run deploy` with failures the host can't fix.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanEnv, siteRoot } from './support/site-copy.mjs';

let home;
let hostile;
let signOnly;
let hookOnly;

before(() => {
  home = mkdtempSync(join(tmpdir(), 'host-git-config-'));
  // A signer that can't sign, as when the key's app never shows its approval to a process the tests start.
  const sign = `[commit]\n\tgpgsign = true\n[tag]\n\tgpgsign = true\n[gpg]\n\tprogram = ${join(home, 'no-signer-here').replace(/\\/g, '/')}\n`;
  // A company hook that turns every commit down.
  const hooks = join(home, 'hooks');
  mkdirSync(hooks);
  writeFileSync(join(hooks, 'pre-commit'), '#!/bin/sh\necho "This commit was turned down by a company hook." >&2\nexit 1\n');
  chmodSync(join(hooks, 'pre-commit'), 0o755);
  const hook = `[core]\n\thooksPath = ${hooks.replace(/\\/g, '/')}\n`;
  signOnly = join(home, 'sign.gitconfig');
  hookOnly = join(home, 'hook.gitconfig');
  hostile = join(home, 'hostile.gitconfig');
  writeFileSync(signOnly, sign);
  writeFileSync(hookOnly, hook);
  writeFileSync(hostile, sign + hook);
});
after(() => rmSync(home, { recursive: true, force: true }));

/** The environment of a process started on a computer whose own Git settings are in `config`. */
function withSettings(config) {
  const env = { ...cleanEnv(), GIT_CONFIG_GLOBAL: config, GIT_CONFIG_SYSTEM: config };
  delete env.GIT_CONFIG_NOSYSTEM;
  return env;
}

test('the made-up settings below do stop a commit made outside the tests', () => {
  for (const [config, why] of [[signOnly, 'signing'], [hookOnly, 'the hook']]) {
    const dir = mkdtempSync(join(home, 'repo-'));
    const env = withSettings(config);
    spawnSync('git', ['init', '-q', '-b', 'main', dir], { env });
    const r = spawnSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'start'], { env, encoding: 'utf8' });
    assert.notEqual(r.status, 0, `${why} let a commit through, so this test checks nothing:\n${r.stdout}${r.stderr}`);
  }
});

test('the tests that make commits pass on a computer that signs commits and runs a hook before each one', () => {
  // One test that commits in a throwaway copy of the site, run the way `npm test` runs it.
  const r = spawnSync(process.execPath, [
    '--disable-warning=ExperimentalWarning', '--import', './test/support/register.mjs', '--test', '--test-reporter=spec',
    '--test-name-pattern=a bare wrangler deploy from a computer', 'test/deploy-gate.test.mjs',
  ], { cwd: siteRoot, env: withSettings(hostile), encoding: 'utf8', timeout: 300_000 });
  const out = `${r.stdout}${r.stderr}`;
  assert.equal(r.status, 0, out);
  assert.match(out, /ℹ pass 1\b/, out);
  assert.match(out, /ℹ fail 0\b/, out);
});

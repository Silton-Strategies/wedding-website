// The optional staging site's wrangler.jsonc names a Worker and a database that end in -staging, and the
// build stops on those names anywhere but the staging branch. GitHub checks a pull request on the commit that
// merging it would make, and a copy may be checked out at a commit rather than on a branch, so neither is on a
// branch of its own. These fail if such a check of the staging branch stops again, or if a pull request that
// would bring the staging names into main passes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './support/site-copy.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
let dir;
let files;
let config;
const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

before(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'staging-branch-')));
  files = mkdtempSync(join(tmpdir(), 'staging-branch-files-'));
  const remote = join(files, 'remote.git');
  mkdirSync(remote);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  git('remote', 'add', 'origin', remote);
  git('commit', '-q', '--allow-empty', '-m', 'start');
  git('switch', '-q', '-c', 'staging');
  git('commit', '-q', '--allow-empty', '-m', 'staging names');
  git('push', '-q', 'origin', 'main', 'staging');
  git('switch', '-q', 'main');
  // Kept outside the git folder, so it never counts as a change there.
  config = join(files, 'wrangler.jsonc');
  writeFileSync(config, `{ "name": "spring-celebration-staging", "d1_databases": [{ "binding": "DB", "database_name": "spring-celebration-staging", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
});
after(() => {
  rmSync(dir, { recursive: true, force: true });
  rmSync(files, { recursive: true, force: true });
});

/** The plain check `npm run build` runs, in the git folder, with only the given variables of GitHub's run. */
function check(env = {}) {
  const child = spawn(process.execPath, [script, '--test-without-sample-check', '--config', config], { cwd: dir, env: { ...cleanEnv(), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}
const STOP = /end in -staging, which belongs only to the staging branch/;

test('a copy checked out at the staging branch\'s newest commit, with no branch of its own, is taken for staging', async () => {
  git('checkout', '-q', '--detach', 'staging');
  try {
    const r = await check();
    assert.equal(r.code, 0, r.out);
    // Only GitHub's copy of the branch is left to say which one it is.
    git('branch', '-q', '-D', 'staging');
    const remoteOnly = await check();
    assert.equal(remoteOnly.code, 0, remoteOnly.out);
  } finally {
    git('switch', '-q', 'main');
    git('branch', '-q', '-f', 'staging', 'origin/staging');
  }
});

test('a commit that main also points to, or that no branch points to, isn\'t taken for staging', async () => {
  git('checkout', '-q', '--detach', 'main');
  try {
    const onMain = await check();
    assert.equal(onMain.code, 1, onMain.out);
    assert.match(onMain.out, /this build is for the branch "main"/);
    // main and staging at the same commit, as just after the staging branch is made.
    git('branch', '-q', '-f', 'staging', 'main');
    const both = await check();
    assert.equal(both.code, 1, both.out);
    assert.match(both.out, /this build is for a branch that couldn't be told/);
    git('commit', '-q', '--allow-empty', '-m', 'on no branch');
    const none = await check();
    assert.equal(none.code, 1, none.out);
    assert.match(none.out, /a branch that couldn't be told/);
  } finally {
    git('switch', '-q', 'main');
    git('branch', '-q', '-f', 'staging', 'origin/staging');
  }
});

test('GitHub\'s check of a pull request into staging passes, and one that would bring the staging names into main stops', async () => {
  // What GitHub's check of a pull request checks out: the commit merging it would make, on no branch.
  git('checkout', '-q', '--detach', 'staging');
  git('commit', '-q', '--allow-empty', '-m', 'the merge GitHub makes to check');
  const run = { GITHUB_ACTIONS: 'true', GITHUB_WORKSPACE: dir };
  try {
    const into = await check({ ...run, GITHUB_BASE_REF: 'staging', GITHUB_HEAD_REF: 'main' });
    assert.equal(into.code, 0, into.out);
    const out = await check({ ...run, GITHUB_BASE_REF: 'main', GITHUB_HEAD_REF: 'staging' });
    assert.equal(out.code, 1, out.out);
    assert.match(out.out, STOP);
    assert.match(out.out, /this build is for a pull request from the branch "staging" into the branch "main"/);
    // A push GitHub checks names its branch the same way.
    assert.equal((await check({ ...run, GITHUB_REF_TYPE: 'branch', GITHUB_REF_NAME: 'staging' })).code, 0);
    // GitHub's word counts only for the folder its run checked out, never for a copy made inside the run.
    const elsewhere = await check({ ...run, GITHUB_WORKSPACE: files, GITHUB_BASE_REF: 'staging' });
    assert.equal(elsewhere.code, 1, elsewhere.out);
    assert.match(elsewhere.out, /a branch that couldn't be told/);
    // Off GitHub's run, the same variables count for nothing.
    assert.equal((await check({ GITHUB_WORKSPACE: dir, GITHUB_BASE_REF: 'staging' })).code, 1);
  } finally {
    git('switch', '-q', 'main');
  }
});

test('a folder on a branch of its own goes by that branch, whatever GitHub\'s run says', async () => {
  const r = await check({ GITHUB_ACTIONS: 'true', GITHUB_WORKSPACE: dir, GITHUB_BASE_REF: 'staging' });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /this build is for the branch "main"/);
  git('switch', '-q', 'staging');
  try {
    assert.equal((await check()).code, 0);
  } finally {
    git('switch', '-q', 'main');
  }
});

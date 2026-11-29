// When the terminal's Git can't reach GitHub, `npm run deploy` may still compare the folder with what GitHub
// Desktop fetched in the last few minutes. These fail if a fetch or pull that failed, which Git records by
// emptying FETCH_HEAD and giving it a new time, counts as one that reached GitHub, so a deploy would compare
// with an old copy of main and put an older site back online.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubStub } from './support/github-stub.mjs';
import { cleanEnv } from './support/site-copy.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
// The terminal's Git refusing to reach the copy on "GitHub", while every Git on the same computer that isn't
// given this, like GitHub Desktop's, still can. The address stays the same, as it does for a real host.
const OFFLINE = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'protocol.file.allow', GIT_CONFIG_VALUE_0: 'never' };
let home;
let dir;
let other;
let configFile;
let fetchHead;
let github;
const ident = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com'];
const git = (...a) => execFileSync('git', ['-C', dir, ...ident, ...a], { stdio: 'ignore' });
/** Moves a file's time back, read from the computer's own clock, which the deploy check reads too. */
const age = (file, ms) => {
  const t = new Date(statSync(file).mtimeMs - ms);
  utimesSync(file, t, t);
};

before(async () => {
  home = mkdtempSync(join(tmpdir(), 'fetch-freshness-'));
  const remote = join(home, 'github.com', 'example-family', 'garden-party.git');
  mkdirSync(remote, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  dir = join(home, 'site');
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  git('remote', 'add', 'origin', remote);
  git('commit', '-q', '--allow-empty', '-m', 'start');
  git('push', '-q', 'origin', 'main');
  // A second copy, standing in for a change merged on GitHub's website.
  other = join(home, 'other');
  execFileSync('git', ['clone', '-q', remote, other]);
  configFile = join(home, 'wrangler.jsonc');
  writeFileSync(configFile, `{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
  fetchHead = join(dir, '.git', 'FETCH_HEAD');
  github = await githubStub();
});
after(() => {
  github.close();
  rmSync(home, { recursive: true, force: true });
});

function deploy(env = {}) {
  const child = spawn(process.execPath, [script, '--test-without-sample-check', '--deploy', '--config', configFile], { cwd: dir, env: { ...cleanEnv(github.env), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

test('with no FETCH_HEAD before it, the deploy check\'s own failed fetch stops the deploy every time and leaves no FETCH_HEAD', async () => {
  rmSync(fetchHead, { force: true });
  for (const run of ['first', 'second']) {
    const r = await deploy(OFFLINE);
    assert.equal(r.code, 1, `${run} run: ${r.out}`);
    assert.match(r.out, /GitHub couldn't be reached/);
    assert.doesNotMatch(r.out, /as it was fetched/);
    assert.equal(existsSync(fetchHead), false, `${run} run left an empty FETCH_HEAD`);
  }
});

test('a git pull that failed doesn\'t count as a fetch that reached GitHub', async () => {
  // An old fetch that did reach GitHub, an hour ago.
  execFileSync('git', ['-C', dir, 'fetch', '-q', 'origin'], { env: { ...process.env, GIT_COMMITTER_DATE: `@${Math.floor(Date.now() / 1000) - 3600} +0000` } });
  age(fetchHead, 60 * 60 * 1000);
  // The host runs git pull, as the stop message says, and it fails, but Git still rewrites FETCH_HEAD.
  const pull = spawnSync('git', ['-C', dir, 'pull', '-q'], { env: { ...process.env, ...OFFLINE, GIT_TERMINAL_PROMPT: '0' } });
  assert.notEqual(pull.status, 0);
  const r = await deploy(OFFLINE);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /GitHub couldn't be reached/);
  assert.doesNotMatch(r.out, /as it was fetched/);
});

test('a fetch from this same origin a minute ago still counts, and the deploy check\'s failed fetch doesn\'t spoil it', async () => {
  // GitHub Desktop, signed in where the terminal isn't, fetched into this folder.
  git('fetch', '-q', 'origin');
  age(fetchHead, 40 * 1000);
  const held = readFileSync(fetchHead, 'utf8');
  assert.match(held, /branch 'main' of /);
  for (const run of ['first', 'second']) {
    const r = await deploy(OFFLINE);
    assert.equal(r.code, 0, `${run} run: ${r.out}`);
    assert.match(r.out, /compared with GitHub's main as it was fetched (?:1 minute|[2-9] minutes) ago/);
    assert.equal(readFileSync(fetchHead, 'utf8'), held, `${run} run changed what FETCH_HEAD holds`);
  }
});

test('a fetch that just moved origin/main counts even after a failed pull emptied FETCH_HEAD, and still stops a folder behind it', async () => {
  execFileSync('git', ['-C', other, ...ident, 'commit', '-q', '--allow-empty', '-m', 'merged on GitHub']);
  execFileSync('git', ['-C', other, 'push', '-q', 'origin', 'main']);
  git('fetch', '-q', 'origin');
  spawnSync('git', ['-C', dir, 'pull', '-q'], { env: { ...process.env, ...OFFLINE, GIT_TERMINAL_PROMPT: '0' } });
  const behind = await deploy(OFFLINE);
  assert.equal(behind.code, 1, behind.out);
  assert.match(behind.out, /GitHub's main has 1 change that this folder doesn't have yet/);
  git('merge', '-q', '--ff-only', 'origin/main');
  const caughtUp = await deploy(OFFLINE);
  assert.equal(caughtUp.code, 0, caughtUp.out);
  assert.match(caughtUp.out, /as it was fetched/);
});

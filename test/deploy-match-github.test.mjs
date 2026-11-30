// A deploy from a computer publishes the folder as it is, so a folder behind GitHub's main would put an older
// site back online, and one ahead of it would publish what GitHub doesn't hold. DEPLOY_OUTSIDE_MAIN lets a
// deploy go on from another branch or with uncommitted changes, and these fail if it lets either of those
// through too, or lets a bare `npx wrangler deploy` publish a build made from something else.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubStub } from './support/github-stub.mjs';
import { copySite, cleanEnv } from './support/site-copy.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
let home;
let config;
let github;
let count = 0;

before(async () => {
  home = mkdtempSync(join(tmpdir(), 'deploy-match-'));
  config = join(home, 'wrangler.jsonc');
  writeFileSync(config, `{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
  // A repository the stand-in GitHub doesn't list to a stranger, as it treats a private one.
  github = await githubStub();
});
after(() => {
  github.close();
  rmSync(home, { recursive: true, force: true });
});

/**
 * A private copy on GitHub and a folder cloned from it, on main with everything pushed. `other` is a second
 * clone, standing in for a change merged on GitHub's website.
 */
function repo() {
  count += 1;
  const remote = join(home, 'github.com', 'example-family', `party-${count}.git`);
  mkdirSync(remote, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  const dir = join(home, `site-${count}`);
  const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  git(dir, 'remote', 'add', 'origin', remote);
  writeFileSync(join(dir, 'page.md'), 'our page\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'start');
  git(dir, 'push', '-q', 'origin', 'main');
  const mergeOnGitHub = () => {
    const other = join(home, `other-${count}`);
    execFileSync('git', ['clone', '-q', remote, other], { stdio: 'ignore' });
    writeFileSync(join(other, 'fix.md'), 'a fix\n');
    git(other, 'add', '-A');
    git(other, 'commit', '-q', '-m', 'merged on GitHub');
    git(other, 'push', '-q', 'origin', 'main');
  };
  return { dir, git: (...a) => git(dir, ...a), mergeOnGitHub };
}

function check(dir, { env = {}, args = ['--deploy'], using = script } = {}) {
  // The engine's own sample pages hold the sample's words on purpose, so the sample check is left out.
  const child = spawn(process.execPath, [using, '--test-without-sample-check', ...args, '--config', config], { cwd: dir, env: { ...cleanEnv(github.env), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}
const waived = { DEPLOY_OUTSIDE_MAIN: '1' };

test('a main behind GitHub\'s, with an uncommitted change, stops even with DEPLOY_OUTSIDE_MAIN', async () => {
  const { dir, mergeOnGitHub } = repo();
  mergeOnGitHub();
  writeFileSync(join(dir, 'wrangler-edit.md'), 'a small local edit\n');
  const r = await check(dir, { env: waived });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /GitHub's main has 1 change that this folder doesn't have yet/);
  assert.match(r.out, /Run git pull/);
  // What the variable passed is still named, and the stop it can't pass offers no way past.
  assert.match(r.out, /Warning: 1 file has changes that aren't committed\. Going on because DEPLOY_OUTSIDE_MAIN is 1/);
  assert.doesNotMatch(r.out.slice(r.out.indexOf('to fix:')), /DEPLOY_OUTSIDE_MAIN=1/);
});

test('another branch stops with DEPLOY_OUTSIDE_MAIN when it is behind or ahead of GitHub\'s main', async () => {
  const ahead = repo();
  ahead.git('switch', '-q', '-c', 'draft');
  ahead.git('commit', '-q', '--allow-empty', '-m', 'only here');
  const r = await check(ahead.dir, { env: waived });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /This folder's branch "draft" has 1 commit that isn't on GitHub's main/);
  assert.match(r.out, /Warning: This folder is on the branch "draft", not main\. Going on because DEPLOY_OUTSIDE_MAIN is 1/);

  const behind = repo();
  behind.git('switch', '-q', '-c', 'draft');
  behind.mergeOnGitHub();
  const b = await check(behind.dir, { env: waived });
  assert.equal(b.code, 1, b.out);
  assert.match(b.out, /GitHub's main has 1 change that this folder's branch "draft" doesn't have yet/);
  assert.match(b.out, /git merge origin\/main/);
});

test('a branch that holds just what GitHub\'s main holds still goes on with DEPLOY_OUTSIDE_MAIN', async () => {
  const { dir, git } = repo();
  git('switch', '-q', '-c', 'draft');
  writeFileSync(join(dir, 'half-done.md'), 'a draft\n');
  const r = await check(dir, { env: waived });
  assert.equal(r.code, 0, r.out);
  // Without the variable it stops, and says how to pass it on purpose.
  const plain = await check(dir);
  assert.equal(plain.code, 1, plain.out);
  assert.match(plain.out, /DEPLOY_OUTSIDE_MAIN=1(?:&&)? npm run deploy/);
});

test('a bare wrangler deploy of a build made from another commit, or with uncommitted changes, stops even with DEPLOY_OUTSIDE_MAIN', async () => {
  const { dir, git } = repo();
  const head = git('rev-parse', 'HEAD');
  // The gate reads the note `npm test` leaves in the site's own dist folder, so it runs from a copy whose
  // note says the tests passed on the very build it names.
  const copy = copySite(join(home, 'gate-site'));
  mkdirSync(join(copy, 'dist'), { recursive: true });
  const gate = (from) => {
    writeFileSync(join(copy, 'dist/.tests-passed'), `${from}\n`);
    writeFileSync(join(copy, 'dist/.build-passed'), 'The build finished.\n');
    return check(dir, { args: ['--from-wrangler', '--built-from', from], using: join(copy, 'scripts/check-config.mjs'), env: { WRANGLER_COMMAND: 'deploy', ...waived } });
  };
  const other = await gate('b'.repeat(40));
  assert.equal(other.code, 1, other.out);
  assert.match(other.out, /The last build was made from another commit \(bbbbbbb\)/);
  assert.match(other.out, /Run npm run deploy instead/);
  assert.doesNotMatch(other.out, /DEPLOY_OUTSIDE_MAIN=1/);
  const dirty = await gate(`${head}-dirty`);
  assert.equal(dirty.code, 1, dirty.out);
  assert.match(dirty.out, /The last build was made while some files had changes that weren't committed/);
  assert.equal((await gate(head)).code, 0);
});

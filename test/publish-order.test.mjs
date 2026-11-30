// Cloudflare may run two builds of the live branch at once, as when two merges land minutes apart, and the
// older one can finish last and put the older site back. These fail if a build of a commit that is no longer
// the branch's newest can publish, if a branch that can't be read stops every publish, or if the message
// that stops a bare `npx wrangler deploy` is buried under Wrangler's own long record of the failed step.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { copySite, cleanEnv } from './support/site-copy.mjs';

const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
let home;
let site;
let config;

before(() => {
  home = mkdtempSync(join(tmpdir(), 'publish-order-'));
  config = join(home, 'wrangler.jsonc');
  writeFileSync(config, `{ "name": "spring-celebration", "d1_databases": [{ "binding": "DB", "database_name": "spring-celebration", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
  // The gate reads the note `npm test` leaves in the site's own dist folder.
  site = copySite(join(home, 'site'));
  mkdirSync(join(site, 'dist'), { recursive: true });
});
after(() => rmSync(home, { recursive: true, force: true }));

const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** A repository with a live branch, and Cloudflare's copy of its newest commit. */
function cloudflareCopy(label) {
  const remote = join(home, `${label}.git`);
  const work = join(home, `${label}-work`);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'live', remote]);
  execFileSync('git', ['init', '-q', '-b', 'live', work]);
  git(work, 'remote', 'add', 'origin', remote);
  git(work, 'commit', '-q', '--allow-empty', '-m', 'first merge');
  git(work, 'push', '-q', 'origin', 'live');
  const copy = join(home, `${label}-cloudflare`);
  execFileSync('git', ['clone', '-q', '--depth', '1', '-b', 'live', pathToFileURL(remote).href, copy], { stdio: 'ignore' });
  const mergeAgain = () => {
    git(work, 'commit', '-q', '--allow-empty', '-m', 'second merge');
    git(work, 'push', '-q', 'origin', 'live');
  };
  return { copy, mergeAgain, head: git(copy, 'rev-parse', 'HEAD') };
}

/** What Wrangler runs on Cloudflare just before it uploads, after the tests left their note for this commit. */
function gate(cwd, head, more = {}) {
  writeFileSync(join(site, 'dist/.tests-passed'), `${head}\n`);
  writeFileSync(join(site, 'dist/.build-passed'), 'The build finished.\n');
  const env = { ...cleanEnv(), WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WORKERS_CI_COMMIT_SHA: head, WRANGLER_COMMAND: 'deploy', ...more };
  const child = spawn(process.execPath, [join(site, 'scripts/check-config.mjs'), '--from-wrangler', '--built-from', head, '--config', config], { cwd, env });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

test('a Cloudflare build publishes when it is of the live branch\'s newest commit, and stops once a newer one is pushed', async () => {
  const { copy, mergeAgain, head } = cloudflareCopy('two-merges');
  const newest = await gate(copy, head);
  assert.equal(newest.code, 0, newest.out);
  assert.doesNotMatch(newest.out, /newer publish|couldn't be read/);
  mergeAgain();
  const older = await gate(copy, head);
  assert.equal(older.code, 1, older.out);
  assert.match(older.out, /Nothing was published from this build, because a newer publish is on its way\. The live branch has moved on to commit [0-9a-f]{7} since this build of [0-9a-f]{7} started/);
  assert.match(older.out, /Nothing needs fixing/);
});

test('a Cloudflare build whose branch can\'t be read on GitHub warns and goes on', async () => {
  const { copy, head } = cloudflareCopy('unreadable');
  git(copy, 'remote', 'set-url', 'origin', join(home, 'gone.git'));
  const r = await gate(copy, head);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Warning: GitHub's live branch couldn't be read from Cloudflare's copy of the repository, so nothing checked that this build is of its newest commit\. The build goes on\./);
  assert.match(r.out, /If this shows on every build, Cloudflare's copy can't reach GitHub by itself, so this check can't run for your site/);
});

// Wrangler runs its build step through a shell, and when that step fails it prints over a hundred lines of
// its own after the message. A shell ended by a signal gets one short line instead. Windows has no such signal.
test('a stopped build step ends the shell Wrangler ran it in, so the message isn\'t buried', { skip: process.platform === 'win32' && 'Windows has no signal to end the shell with' }, () => {
  const bare = mkdtempSync(join(home, 'no-tests-'));
  rmSync(join(site, 'dist/.tests-passed'), { force: true });
  const quote = (p) => `'${p.replace(/'/g, `'\\''`)}'`;
  // The trailing exit keeps the shell from handing its place to Node, as some shells do with a single command.
  const command = `${quote(process.execPath)} ${quote(join(site, 'scripts/check-config.mjs'))} --from-wrangler --config ${quote(config)}; exit 7`;
  const r = spawnSync('/bin/sh', ['-c', command], { cwd: bare, encoding: 'utf8', env: { ...cleanEnv(), WRANGLER_COMMAND: 'deploy' } });
  assert.match(r.stderr, /Nothing was published, because the kit's tests didn't run on this build/);
  assert.equal(r.signal, 'SIGTERM', `${r.status} ${r.stderr}`);
  // Run any other way, it only fails, and nothing else is ended.
  const direct = spawnSync(process.execPath, [join(site, 'scripts/check-config.mjs'), '--from-wrangler', '--config', config], { cwd: bare, encoding: 'utf8', env: { ...cleanEnv(), WRANGLER_COMMAND: 'deploy' } });
  assert.equal(direct.status, 1, direct.stderr);
  assert.equal(direct.signal, null);
});

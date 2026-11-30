// Cloudflare's GitHub deploys (Path A) run the build command typed in the dashboard and then publish, and they
// may skip the check Wrangler runs before it publishes. These fail if a build whose command runs no tests could
// still go live, if the note that the tests passed could be left without running them, or if a new staging
// Worker's first build tells the hosts to rename it to the live site's name.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { shellCommand, startedBy, testsFollowBuild } from '../scripts/build-command.mjs';
import { TESTS_LOCK, withDeployGate, withoutTestsLock } from '../scripts/site-name.mjs';
import { BUILD_PASSED, TESTS_PASSED } from '../scripts/record-tests.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
const NAME = 'spring-celebration';
// Linux lists every process's command line in /proc, and Cloudflare's build machines run Linux.
const noProc = !existsSync('/proc/self/stat') && 'only Linux lists the commands that started a process';
let home;
let config;

before(() => {
  home = mkdtempSync(join(tmpdir(), 'build-tests-gate-'));
  config = join(home, 'wrangler.jsonc');
  writeFileSync(config, JSON.stringify({ name: NAME, d1_databases: [{ binding: 'DB', database_name: NAME, database_id: ID }], vars: { DEMO_MODE: 'false' } }));
});
after(() => rmSync(home, { recursive: true, force: true }));

/** Cloudflare's own variables for a build of the live branch. */
const cloudflare = (more = {}) => ({ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: NAME, REPO_PRIVATE_CONFIRMED: '1', ...more });
/**
 * A real Workers Builds run, which names its build. Only these read the command that started them, so only
 * a test that starts the check from a shell of its own sets it, and the shells that started the tests can't count.
 */
const BUILD = { WORKERS_CI_BUILD_UUID: 'b0c1d2e3-0000-4000-8000-000000000000' };

function run(cmd, args, env = {}) {
  const child = spawn(cmd, args, { cwd: home, env: { ...cleanEnv(), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

/** A chain of processes, nearest first, as Linux would list them. */
const chain = (...argvs) => {
  const table = new Map(argvs.map((argv, i) => [100 + i, { argv, ppid: i + 1 < argvs.length ? 101 + i : 1 }]));
  return { pid: 100, read: (pid) => table.get(pid) };
};

test('the command typed for the build is read from the shells that started it, and npm\'s own script shell is left out', () => {
  assert.equal(shellCommand(['/bin/sh', '-c', 'npm run build && npm test']), 'npm run build && npm test');
  assert.equal(shellCommand(['bash', '-ec', 'npm run build']), 'npm run build');
  assert.equal(shellCommand(['/bin/bash', '/tmp/build.sh'], () => 'cd repo\nnpm run build\nnpm test\n'), 'cd repo\nnpm run build\nnpm test\n');
  assert.equal(shellCommand(['node', 'scripts/check-config.mjs']), undefined);
  const own = 'node scripts/check-config.mjs && node scripts/check-contrast.mjs && astro build && node scripts/check-private.mjs';
  const npmBuild = ['node', 'scripts/check-config.mjs'];
  const viaNpm = (typed) => chain(npmBuild, ['sh', '-c', own], ['node', '/usr/bin/npm', 'run', 'build'], ['/bin/sh', '-c', typed], ['runner']);
  assert.deepEqual(startedBy(viaNpm('npm run build')), [own, 'npm run build']);
  // Cloudflare's usual command for Astro runs no tests, and the kit's own build script is never taken for it.
  assert.equal(testsFollowBuild({ own, ...viaNpm('npm run build') }).follow, false);
  assert.equal(testsFollowBuild({ own, ...viaNpm('npm ci && npm run build') }).command, 'npm ci && npm run build');
  for (const typed of ['npm run build && npm test', 'npm run build && npm run test', 'npm run build && npm t', 'npm run build && npm run check']) {
    assert.equal(testsFollowBuild({ own, ...viaNpm(typed) }).follow, true, typed);
  }
  // Tests run before the build count for nothing, since the build empties the folder their note goes in.
  assert.equal(testsFollowBuild({ own, ...viaNpm('npm test && npm run build') }).follow, false);
  // Only && waits for the build to pass. Tests run after any other joiner leave their note on a build that stopped partway.
  for (const typed of ['npm run build; npm test', 'npm run build || npm test', 'npm run build\nnpm test', 'npm run build & npm test', 'npm run build && echo done; npm test', 'npm run build | tee build.log && npm test']) {
    assert.equal(testsFollowBuild({ own, ...viaNpm(typed) }).follow, false, typed);
  }
  assert.equal(testsFollowBuild({ own, ...viaNpm('npm run build && npm run check:contrast && npm test') }).follow, true);
  // A build started as npx astro build is read the same way.
  assert.equal(testsFollowBuild({ own: undefined, ...chain(npmBuild, ['node', 'astro', 'build'], ['sh', '-c', 'npx astro build']) }).follow, false);
  // No command that builds the site could be read, so the check before the publish is left to decide.
  assert.equal(testsFollowBuild({ own, ...chain(npmBuild, ['node', 'runner']) }).follow, undefined);
});

test('a Workers Builds run whose command runs no tests stops in the build, before anything reaches the deploy step', { skip: noProc }, async () => {
  const check = `"${process.execPath}" "${script}" --test-without-sample-check --config "${config}"`;
  // `exit` ends each command after the check, so the words after it are only read, never run.
  const bare = await run('/bin/sh', ['-c', `${check}; exit $?; npm run build`], cloudflare(BUILD));
  assert.equal(bare.code, 1, bare.out);
  assert.match(bare.out, /Nothing was published, because this build's command \(.+\) doesn't run the kit's tests after the build, joined to it with &&/);
  assert.match(bare.out, /set the Build command to npm run build && npm test/);
  const tested = await run('/bin/sh', ['-c', `${check} && exit 0 && npm test`], cloudflare(BUILD));
  assert.equal(tested.code, 0, tested.out);
  assert.doesNotMatch(tested.out, /doesn't run the kit's tests/);
  // Away from a real Workers Builds run the command isn't read at all.
  assert.equal((await run('/bin/sh', ['-c', `${check}; exit $?`], cloudflare())).code, 0);
});

test('on Cloudflare the build names no file Wrangler can publish until npm test passes on it', async () => {
  const built = JSON.stringify({ name: NAME, main: 'entry.mjs' });
  const locked = JSON.parse(withDeployGate(built, 'a'.repeat(40), true));
  assert.equal(locked.main, `${TESTS_LOCK}entry.mjs`);
  assert.match(locked.main, /tests-did-not-run/);
  assert.equal(JSON.parse(withoutTestsLock(JSON.stringify(locked))).main, 'entry.mjs');
  // Locking twice doesn't stack, and a build away from Cloudflare isn't locked.
  assert.equal(JSON.parse(withDeployGate(JSON.stringify(locked), undefined, true)).main, locked.main);
  assert.equal(JSON.parse(withDeployGate(built, undefined)).main, 'entry.mjs');

  // `npm test` at the end of a Cloudflare build command leaves its note, runs the check Wrangler would, and
  // only then names the site's own file again.
  const site = copySite(join(mkdtempSync(join(tmpdir(), 'build-tests-gate-site-')), 'site'));
  try {
    execFileSync('git', ['init', '-q', '-b', 'live', site]);
    execFileSync('git', ['-C', site, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']);
    mkdirSync(join(site, 'dist', 'server'), { recursive: true });
    const wrangler = join(site, 'dist', 'server', 'wrangler.json');
    writeFileSync(wrangler, JSON.stringify(locked));
    const record = (env) => spawnSync(process.execPath, [join(site, 'scripts/record-tests.mjs')], { cwd: site, env: { ...cleanEnv(), ...env }, encoding: 'utf8' });
    // Run by hand, outside npm test, it leaves no note and unlocks nothing.
    const byHand = record(cloudflare());
    assert.equal(byHand.status, 1, byHand.stdout + byHand.stderr);
    assert.match(byHand.stderr, /only runs as the last step of npm test, after every test has passed\. Run npm test instead\./);
    assert.equal(existsSync(join(site, 'dist', TESTS_PASSED)), false);
    assert.equal(JSON.parse(readFileSync(wrangler, 'utf8')).main, locked.main);
    // A build of a commit that is no longer the live branch's newest stops there too, still locked, since
    // Cloudflare builds the newer one as well and this older one could finish last.
    const remote = join(site, '..', 'github.git');
    const g = (...a) => execFileSync('git', ['-C', site, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { stdio: 'ignore' });
    const buildCommit = execFileSync('git', ['-C', site, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    execFileSync('git', ['init', '-q', '--bare', '-b', 'live', remote]);
    g('commit', '-q', '--allow-empty', '-m', 'a newer merge into live');
    g('remote', 'add', 'origin', remote);
    g('push', '-q', 'origin', 'live');
    // Tests run after a build that stopped partway, as with `npm run build; npm test`, unlock nothing.
    const unfinished = record({ ...cloudflare(), npm_lifecycle_event: 'test' });
    assert.equal(unfinished.status, 1, unfinished.stdout + unfinished.stderr);
    assert.match(unfinished.stderr, /Nothing was published, because this build didn't finish\. One of its checks stopped it, like the privacy check/);
    assert.match(unfinished.stderr, /with && between them/);
    assert.equal(JSON.parse(readFileSync(wrangler, 'utf8')).main, locked.main);
    writeFileSync(join(site, 'dist', BUILD_PASSED), 'The build finished.\n');
    const older = record({ ...cloudflare(), npm_lifecycle_event: 'test', WORKERS_CI_COMMIT_SHA: buildCommit });
    assert.equal(older.status, 1, older.stdout + older.stderr);
    assert.match(older.stderr, /Nothing was published from this build, because a newer publish is on its way/);
    assert.equal(JSON.parse(readFileSync(wrangler, 'utf8')).main, locked.main);
    const r = record({ ...cloudflare(), npm_lifecycle_event: 'test' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(existsSync(join(site, 'dist', TESTS_PASSED)), true);
    assert.equal(JSON.parse(readFileSync(wrangler, 'utf8')).main, 'entry.mjs');
  } finally {
    rmSync(join(site, '..'), { recursive: true, force: true });
  }
});

test('a new staging Worker\'s first build, on main, is told only to set its branch to staging', async () => {
  const r = await run(process.execPath, [script, '--test-without-sample-check', '--config', config], cloudflare({ WORKERS_CI_BRANCH: 'main', WRANGLER_CI_OVERRIDE_NAME: `${NAME}-staging` }));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Found 1 thing to fix/);
  assert.match(r.out, /This build is for the staging Worker "spring-celebration-staging", but Cloudflare built the branch "main" for it, so nothing was put online/);
  assert.match(r.out, /Set the production branch to staging/);
  assert.doesNotMatch(r.out, /production branch to live|rename the Worker|change "name" and "database_name"/);
  // On the staging branch, a wrangler.jsonc that still has the live names is fixed there, not by a rename.
  const names = await run(process.execPath, [script, '--test-without-sample-check', '--config', config], cloudflare({ WORKERS_CI_BRANCH: 'staging', WRANGLER_CI_OVERRIDE_NAME: `${NAME}-staging` }));
  assert.equal(names.code, 1, names.out);
  assert.match(names.out, /Found 1 thing to fix/);
  assert.match(names.out, /On the staging branch only, set "name" and "database_name" in wrangler\.jsonc to spring-celebration-staging/);
  assert.doesNotMatch(names.out, /rename the Worker|Only the "live" branch publishes/);
});

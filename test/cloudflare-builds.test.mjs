// What Cloudflare's GitHub deploys (Path A) do in the cases a family can't see from GitHub: a copy of the
// repository that holds only the live branch and can't fetch main, a build command that runs no tests, and
// a variable that switches a check off and stays set for every later build. Each test fails if a publish
// would stop for nothing a host can fix, or go live with a check quietly off.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { githubStub } from './support/github-stub.mjs';
import { copySite, cleanEnv } from './support/site-copy.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const NAME = 'spring-celebration';
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
const REPO = 'example-family/spring-celebration';
const ci = (more = {}) => ({ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: NAME, ...more });
let home;
let config;
let github;

before(async () => {
  home = mkdtempSync(join(tmpdir(), 'cloudflare-builds-'));
  config = join(home, 'wrangler.jsonc');
  writeFileSync(config, `{ "name": "${NAME}", "d1_databases": [{ "binding": "DB", "database_name": "${NAME}", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
  github = await githubStub();
});
after(() => {
  github.close();
  rmSync(home, { recursive: true, force: true });
});

function run(args, { cwd, env = {}, using = script }) {
  // The engine's own sample pages hold the sample's words on purpose, so the sample check is left out.
  const child = spawn(process.execPath, [using, ...(using === script ? ['--test-without-sample-check'] : []), ...args], { cwd, env: { ...cleanEnv(github.env), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

/**
 * A repository on GitHub with main and a live branch, and Cloudflare's copy of it: only the live branch,
 * only its newest commit. `edit` adds a commit straight on live first.
 */
function cloudflareCopy(label, { edit = false } = {}) {
  const work = join(home, `${label}-work`);
  const remote = join(home, `${label}.git`);
  const g = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { stdio: 'ignore' });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  execFileSync('git', ['init', '-q', '-b', 'main', work]);
  writeFileSync(join(work, 'event.md'), 'our event');
  g(work, 'add', '-A');
  g(work, 'commit', '-q', '-m', 'our event');
  g(work, 'switch', '-q', '-c', 'live');
  if (edit) {
    writeFileSync(join(work, 'straight-on-live.md'), 'an edit on live');
    g(work, 'add', '-A');
    g(work, 'commit', '-q', '-m', 'edit on live');
  }
  g(work, 'remote', 'add', 'origin', remote);
  g(work, 'push', '-q', 'origin', 'main', 'live');
  const copy = join(home, `${label}-cloudflare`);
  execFileSync('git', ['clone', '-q', '--depth', '1', '--single-branch', '-b', 'live', pathToFileURL(remote).href, copy], { stdio: 'ignore' });
  return { copy, remote, g };
}

test('a live build whose shallow, live-only copy can\'t fetch main warns and goes on', async () => {
  const { copy, g } = cloudflareCopy('refused');
  // GitHub asks for a sign-in the copy can't give, as for a private repository.
  g(copy, 'remote', 'set-url', 'origin', `${github.env.GITHUB_GIT_URL}/github.com/${REPO}.git`);
  const r = await run(['--config', config], { cwd: copy, env: ci() });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Warning: GitHub's main couldn't be read from Cloudflare's copy of the repository, so nothing checked that the live branch holds only what main holds\. The build goes on\./);
  // Nothing shows yet how Cloudflare's copy reaches a private repository, so the host is told what a warning on every build means.
  assert.match(r.out, /If this shows on every build, Cloudflare's copy can't reach GitHub by itself, so this check can't run for your site, and that look at Deployments after each publish stands in for it\./);
  assert.doesNotMatch(r.out, /Nothing was published/);
});

test('a shallow, live-only copy that can fetch main still stops a change made straight on live', async () => {
  const clean = cloudflareCopy('answering');
  const r = await run(['--config', config], { cwd: clean.copy, env: ci({ REPO_PRIVATE_CONFIRMED: '1' }) });
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /main couldn't be read/);
  const edited = cloudflareCopy('edited', { edit: true });
  const stopped = await run(['--config', config], { cwd: edited.copy, env: ci({ REPO_PRIVATE_CONFIRMED: '1' }) });
  assert.equal(stopped.code, 1, stopped.out);
  assert.match(stopped.out, /the live branch holds something that isn't on main/);
});

test('a Cloudflare build publishes only when the tests ran on that build', async () => {
  const site = copySite(join(mkdtempSync(join(tmpdir(), 'cloudflare-builds-site-')), 'site'));
  const gate = (built) => run(['--from-wrangler', ...(built ? ['--built-from', built] : []), '--config', config], { cwd: site, env: ci({ WRANGLER_COMMAND: 'deploy' }), using: join(site, 'scripts/check-config.mjs') });
  const commit = 'a'.repeat(40);
  try {
    // `npm run build` alone, Cloudflare's usual build command for Astro.
    mkdirSync(join(site, 'dist'), { recursive: true });
    const none = await gate(commit);
    assert.equal(none.code, 1, none.out);
    assert.match(none.out, /Nothing was published, because the kit's tests didn't run on this build/);
    assert.match(none.out, /set the Build command to npm run build && npm test/);
    // `npm test` after the build leaves its note, and the same build then goes on.
    execFileSync('git', ['init', '-q', '-b', 'live', site]);
    execFileSync('git', ['-C', site, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']);
    execFileSync(process.execPath, [join(site, 'scripts/record-tests.mjs')], { cwd: site, env: { ...process.env, npm_lifecycle_event: 'test' } });
    const head = execFileSync('git', ['-C', site, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    // Tests that ran after a build that stopped partway, as with `npm run build; npm test`, don't count.
    const unfinished = await gate(head);
    assert.equal(unfinished.code, 1, unfinished.out);
    assert.match(unfinished.out, /Nothing was published, because this build didn't finish/);
    // The privacy check, the build's last step, leaves this note when it passes.
    writeFileSync(join(site, 'dist', '.build-passed'), 'The build finished.\n');
    assert.equal((await gate(head)).code, 0);
    // A note left by tests on another commit doesn't count for this build.
    const other = await gate(commit);
    assert.equal(other.code, 1, other.out);
  } finally {
    rmSync(join(site, '..'), { recursive: true, force: true });
  }
});

test('every variable that switches a check off is named first in each deploy\'s output', async () => {
  const { copy } = cloudflareCopy('waived');
  const r = await run(['--config', config], { cwd: copy, env: ci({ ALLOW_LIVE_NOT_ON_MAIN: '1', REPO_PRIVATE_CONFIRMED: '1', KEEP_SAMPLE_WORDS: 'Quillmere' }) });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^Warning: These variables are set, and each one turns a check off for every build while it stays set: REPO_PRIVATE_CONFIRMED \(the check that GitHub says the repository is private\), KEEP_SAMPLE_WORDS \(the check for the sample's made-up names and places\), ALLOW_LIVE_NOT_ON_MAIN \(the check that the live branch holds only what main holds\)\. Delete each one under your Worker's Settings, Build, Variables and secrets once the build it was set for is done/);
  // From a computer each one is typed for a single deploy, so it isn't repeated there.
  const plain = await run(['--config', config], { cwd: copy, env: { ALLOW_LIVE_NOT_ON_MAIN: '1' } });
  assert.doesNotMatch(plain.out, /turns a check off/);
});

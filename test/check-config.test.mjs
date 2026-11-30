// Runs scripts/check-config.mjs the way Cloudflare's GitHub deploys and `npm run deploy` do, against
// throwaway Wrangler configs. Each test fails if a gate between a change and the live site comes back open.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { githubStub } from './support/github-stub.mjs';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { withDeployGate, DEPLOY_GATE } from '../scripts/site-name.mjs';
import { sampleConfig } from './support/sample-shape.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
/** A made-up Cloudflare account id, which the demo's deploy needs in its environment. */
const ACCOUNT = { CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef' };
const REPO = 'example-family/our-celebration';
let dir;
let configs;
let remote;
let github;
/** What the stand-in GitHub says about the test repository. See test/support/github-stub.mjs. */
const say = (a) => github.answers.set(REPO, a);
const forget = () => github.answers.delete(REPO);
const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { stdio: 'ignore' });

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'check-config-'));
  configs = mkdtempSync(join(tmpdir(), 'check-config-files-'));
  // A git folder on main with everything committed and pushed, as `npm run deploy` expects. Its origin is a
  // folder on this computer whose path reads like a GitHub address, so the deploy check can compare main
  // with it and still knows which repository to ask the stand-in GitHub about.
  remote = join(configs, 'github.com', `${REPO}.git`);
  mkdirSync(remote, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  git('remote', 'add', 'origin', remote);
  git('commit', '-q', '--allow-empty', '-m', 'start');
  git('push', '-q', 'origin', 'main');
  github = await githubStub();
});
after(() => {
  github.close();
  rmSync(dir, { recursive: true, force: true });
  rmSync(configs, { recursive: true, force: true });
});

/** Writes a Wrangler config, runs the check on it and returns its exit code and output. */
async function check(config, { env = {}, args = [], cwd, sample = false, using = script } = {}) {
  // Kept outside the git folder, so writing it never counts as an uncommitted change.
  const file = join(configs, `w-${Math.random().toString(36).slice(2)}.jsonc`);
  writeFileSync(file, config);
  // Cloudflare's own variables are left out, and so is any proxy, so the stand-in GitHub is reached directly.
  const clean = cleanEnv(github.env);
  // Run without blocking, so the stand-in GitHub in this process can answer. The kit's own sample pages
  // are checked only by the tests that say so.
  const child = spawn(process.execPath, [using, '--config', file, ...(sample ? [] : ['--test-without-sample-check']), ...args], { cwd: cwd ?? dir, env: { ...clean, ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

const site = ({ name = 'spring-celebration', db = name, id = `"database_id": "${ID}",`, demo = '"false"' } = {}) => `{
  // A family's site
  "name": "${name}",
  "d1_databases": [{ "binding": "DB", "database_name": "${db}", ${id} }],
  "vars": { "DEMO_MODE": ${demo} },
}`;
const ci = (more = {}) => ({ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: 'spring-celebration', ...more });

test('a correct site passes, on a deploy and on the live branch of a private repository', async () => {
  assert.equal((await check(site(), { args: ['--deploy'] })).code, 0);
  const r = await check(site(), { env: ci() });
  assert.equal(r.code, 0, r.out);
});

test('Cloudflare builds of any branch but live stop before deploying', async () => {
  const r = await check(site(), { env: ci({ WORKERS_CI_BRANCH: 'main' }) });
  assert.equal(r.code, 1);
  assert.match(r.out, /Only the "live" branch publishes/);
  assert.match(r.out, /Branch control/);
  assert.equal((await check(site(), { env: ci({ WORKERS_CI_BRANCH: 'fix-typo' }) })).code, 1);
});

test('a Worker name Cloudflare overrides must match wrangler.jsonc', async () => {
  const r = await check(site(), { env: ci({ WRANGLER_CI_OVERRIDE_NAME: 'spring' }) });
  assert.equal(r.code, 1);
  assert.match(r.out, /Cloudflare is building the Worker "spring"/);
  // A demo config deployed onto a real Worker's name: the first advice is to turn demo mode off.
  const demo = await check(site({ name: 'spring-demo', demo: '"true"' }), { env: ci({ WRANGLER_CI_OVERRIDE_NAME: 'spring' }) });
  assert.equal(demo.code, 1);
  assert.match(demo.out, /- Set DEMO_MODE to "false"/);
});

test('demo mode on a Worker named for an event leads with turning demo mode off', async () => {
  const r = await check(site({ demo: '"true"' }), { args: ['--deploy'] });
  assert.equal(r.code, 1);
  assert.match(r.out, /set DEMO_MODE to "false"/);
  assert.doesNotMatch(r.out, /include the word demo \(for example/);
});

test('an unquoted DEMO_MODE is refused, because the site would read it as off', async () => {
  const r = await check(site({ demo: 'true' }));
  assert.equal(r.code, 1);
  assert.match(r.out, /DEMO_MODE should be "false", in quotes/);
});

test('a commented-out database_id does not count as set', async () => {
  // The commented id sits on its own line, as a host would leave it, so the brackets after it still count.
  const r = await check(site({ id: `\n    // "database_id": "${ID}",\n  ` }), { env: ci() });
  assert.equal(r.code, 1);
  assert.match(r.out, /add the "database_id"/);
  const block = await check(site({ id: `/* "database_id": "${ID}", */` }), { env: ci() });
  assert.equal(block.code, 1);
});

test('Cloudflare builds of a public repository stop', async () => {
  say({ git: 'public', api: 200 });
  try {
    const r = await check(site(), { env: ci() });
    assert.equal(r.code, 1);
    assert.match(r.out, /is public/);
    assert.match(r.out, /Use this template/);
  } finally {
    forget();
  }
});

test('a deploy from a computer of a public repository stops too', async () => {
  say({ git: 'public', api: 200 });
  try {
    const r = await check(site(), { args: ['--deploy'] });
    assert.equal(r.code, 1);
    assert.match(r.out, /is public/);
  } finally {
    forget();
  }
});

test('a private repository is told apart by Git alone, so GitHub\'s API and its hourly cap are never needed', async () => {
  const before = github.asked.api;
  const r = await check(site(), { env: ci() });
  assert.equal(r.code, 0, r.out);
  assert.equal(github.asked.api, before);
  assert.ok(github.asked.git > 0);
});

test('a repository Git lists to strangers stops as public, even while GitHub\'s API is capped', async () => {
  say({ git: 'public', api: { status: 403, headers: { 'x-ratelimit-remaining': '0' } } });
  try {
    for (const env of [ci(), ci({ REPO_PRIVATE_CONFIRMED: '1' })]) {
      const r = await check(site(), { env });
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /is public/);
    }
  } finally {
    forget();
  }
});

test('a fork of the kit stops with advice to use the template, even when the hosts confirmed it is private', async () => {
  say({ git: 'public', api: { status: 200, body: { fork: true, private: false } } });
  try {
    for (const run of [{ env: ci() }, { args: ['--deploy'] }, { env: ci({ REPO_PRIVATE_CONFIRMED: '1' }) }]) {
      const r = await check(site(), run);
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /is a fork of the kit/);
      assert.match(r.out, /Use this template/);
    }
  } finally {
    forget();
  }
});

test('when GitHub cannot answer, the deploy stops unless the hosts confirm the repository is private', async () => {
  for (const status of [403, 429, 500]) {
    say({ git: 'down', api: status });
    try {
      const r = await check(site(), { env: ci() });
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, new RegExp(`GitHub answered ${status}`));
      assert.match(r.out, /REPO_PRIVATE_CONFIRMED/);
      // Waiting helps only when GitHub said it is capping answers.
      if (status === 429) assert.match(r.out, /try again in a few minutes/);
      else assert.doesNotMatch(r.out, /try again/);
      const ok = await check(site(), { env: ci({ REPO_PRIVATE_CONFIRMED: '1' }) });
      assert.equal(ok.code, 0, ok.out);
      assert.match(ok.out, /Going on because REPO_PRIVATE_CONFIRMED is 1\. A public answer would still stop the deploy/);
    } finally {
      forget();
    }
  }
  say({ git: 'down', api: { status: 403, headers: { 'x-ratelimit-remaining': '0' } } });
  try {
    assert.match((await check(site(), { env: ci() })).out, /GitHub limits how often it answers.*try again in a few minutes/);
  } finally {
    forget();
  }
  say({ git: 'down' });
  try {
    const down = await check(site(), { env: ci({ GITHUB_API_URL: 'http://127.0.0.1:9' }) });
    assert.equal(down.code, 1, down.out);
    assert.match(down.out, /couldn’t be reached/);
    assert.doesNotMatch(down.out, /try again/);
    // The same from a computer, where the advice is how to run the deploy.
    const local = await check(site(), { args: ['--deploy'], env: { GITHUB_API_URL: 'http://127.0.0.1:9' } });
    assert.equal(local.code, 1, local.out);
    assert.match(local.out, /REPO_PRIVATE_CONFIRMED=1(?:&&)? npm run deploy/);
  } finally {
    forget();
  }
});

test('GitHub gets a second try before the deploy stops', async () => {
  let asked = 0;
  // A 404 with Git down could be a network that blocks GitHub, so the second answer here says private outright.
  say({ git: 'down', api: () => { asked += 1; return asked === 1 ? 429 : { status: 200, body: { private: true } }; } });
  try {
    const r = await check(site(), { env: ci() });
    assert.equal(r.code, 0, r.out);
    assert.equal(asked, 2);
  } finally {
    forget();
  }
});

test('a Cloudflare copy with no GitHub address stops a deploy unless the hosts confirm it', async () => {
  const bare = mkdtempSync(join(tmpdir(), 'check-config-bare-'));
  try {
    execFileSync('git', ['init', '-q', '-b', 'main', bare]);
    execFileSync('git', ['-C', bare, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']);
    const r = await check(site(), { env: ci(), cwd: bare });
    assert.equal(r.code, 1);
    assert.match(r.out, /no git remote named origin/);
    assert.doesNotMatch(r.out, /try again/);
    const ok = await check(site(), { env: ci({ REPO_PRIVATE_CONFIRMED: '1' }), cwd: bare });
    assert.equal(ok.code, 0, ok.out);
    // GitHub was never asked, so nothing would have stopped a public copy.
    assert.doesNotMatch(ok.out, /A public answer would still stop/);
  } finally {
    rmSync(bare, { recursive: true, force: true });
  }
});

test('a downloaded ZIP copy can\'t deploy from a computer, and is offered no way past', async () => {
  const zip = mkdtempSync(join(tmpdir(), 'check-config-zip-'));
  try {
    const env = { REPO_PRIVATE_CONFIRMED: '1' };
    const r = await check(site(), { args: ['--deploy'], cwd: zip, env });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /isn't a Git copy/);
    assert.match(r.out, /GitHub Desktop or git clone, not Download ZIP/);
    assert.doesNotMatch(r.out, /DEPLOY_OUTSIDE_MAIN|REPO_PRIVATE_CONFIRMED|try again/);
    // Passing the main check on purpose still leaves the copy with no GitHub address.
    const outside = await check(site(), { args: ['--deploy'], cwd: zip, env: { ...env, DEPLOY_OUTSIDE_MAIN: '1' } });
    assert.equal(outside.code, 1, outside.out);
    assert.match(outside.out, /has no GitHub address/);
    assert.doesNotMatch(outside.out, /REPO_PRIVATE_CONFIRMED|try again/);
    // A Git copy that was never connected to GitHub stops the same way.
    execFileSync('git', ['init', '-q', '-b', 'main', zip]);
    execFileSync('git', ['-C', zip, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']);
    const local = await check(site(), { args: ['--deploy'], cwd: zip, env });
    assert.equal(local.code, 1, local.out);
    assert.match(local.out, /has no GitHub address/);
  } finally {
    rmSync(zip, { recursive: true, force: true });
  }
});

test('a deploy from a computer stops while its main and GitHub\'s main differ', async () => {
  git('commit', '-q', '--allow-empty', '-m', 'made here');
  try {
    const ahead = await check(site(), { args: ['--deploy'] });
    assert.equal(ahead.code, 1, ahead.out);
    assert.match(ahead.out, /1 commit on main that isn't on GitHub yet/);
    assert.doesNotMatch(ahead.out, /DEPLOY_OUTSIDE_MAIN/);
    assert.equal((await check(site(), { args: ['--deploy'], env: { DEPLOY_OUTSIDE_MAIN: '1' } })).code, 1);
    git('push', '-q', 'origin', 'main');
    assert.equal((await check(site(), { args: ['--deploy'] })).code, 0);
    // A change merged on GitHub's website that this folder hasn't pulled.
    git('reset', '-q', '--hard', 'HEAD~1');
    const behind = await check(site(), { args: ['--deploy'] });
    assert.equal(behind.code, 1, behind.out);
    assert.match(behind.out, /GitHub's main has 1 change that this folder doesn't have yet/);
    assert.match(behind.out, /git pull/);
    // Passing the branch check on purpose doesn't pass this one, so it isn't offered.
    assert.doesNotMatch(behind.out, /DEPLOY_OUTSIDE_MAIN/);
    assert.equal((await check(site(), { args: ['--deploy'], env: { DEPLOY_OUTSIDE_MAIN: '1' } })).code, 1);
  } finally {
    git('fetch', '-q', 'origin', 'main');
    git('reset', '-q', '--hard', 'FETCH_HEAD');
  }
});

test('a Cloudflare build that names no branch stops, unless the hosts pass it on purpose', async () => {
  const r = await check(site(), { env: ci({ WORKERS_CI_BRANCH: '' }) });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /didn't say which branch/);
  assert.match(r.out, /ALLOW_UNKNOWN_BRANCH/);
  const ok = await check(site(), { env: ci({ WORKERS_CI_BRANCH: '', ALLOW_UNKNOWN_BRANCH: '1' }) });
  assert.equal(ok.code, 0, ok.out);
});

test('a staging Worker publishes from the staging branch, and only a Worker named for staging does', async () => {
  const staging = site({ name: 'spring-celebration-staging' });
  const ok = await check(staging, { env: ci({ WORKERS_CI_BRANCH: 'staging', WRANGLER_CI_OVERRIDE_NAME: 'spring-celebration-staging' }) });
  assert.equal(ok.code, 0, ok.out);
  const r = await check(site(), { env: ci({ WORKERS_CI_BRANCH: 'staging' }) });
  assert.equal(r.code, 1);
  assert.match(r.out, /Only the "live" branch publishes/);
});

test('a Worker name Cloudflare won\'t take stops the build with the rule for names', async () => {
  for (const name of ['Spring_Celebration', 'spring celebration', '-spring', 'x'.repeat(64)]) {
    const r = await check(site({ name }));
    assert.equal(r.code, 1, name);
    assert.match(r.out, /can use only lowercase letters, numbers and hyphens/);
  }
});

test('a Cloudflare Worker named for the sample is never offered as the way forward', async () => {
  const r = await check(site({ name: 'my-event-site' }), { env: ci({ WRANGLER_CI_OVERRIDE_NAME: 'spring-celebration' }) });
  assert.equal(r.code, 1);
  assert.match(r.out, /Cloudflare is building the Worker "spring-celebration"/);
  assert.doesNotMatch(r.out, /connect GitHub to a Worker named my-event-site/);
});

test('Wrangler runs the deploy checks before it publishes a build, but not for its local test server', async () => {
  // The build step `astro build` adds to the Wrangler config it writes.
  const built = JSON.parse(withDeployGate(JSON.stringify({ name: 'spring-celebration', main: 'entry.mjs' })));
  assert.equal(built.build.command, DEPLOY_GATE);
  assert.equal(built.main, 'entry.mjs');
  // The gate reads the note `npm test` leaves in the site's own dist folder, so it runs from a copy whose
  // note this test writes, never from this folder's own build.
  const copy = copySite(join(configs, 'gate-site'));
  mkdirSync(join(copy, 'dist'), { recursive: true });
  const gate = (config, env) => check(config, { args: ['--from-wrangler'], env, using: join(copy, 'scripts/check-config.mjs') });
  const sample = site({ name: 'my-event-site' });
  // No tests ran on this build, so nothing is published, even from `npm run deploy`.
  const untested = await gate(site(), { WRANGLER_COMMAND: 'deploy' });
  assert.equal(untested.code, 1, untested.out);
  assert.match(untested.out, /the kit's tests didn't run on this build/);
  assert.match(untested.out, /Run npm run deploy instead/);
  assert.equal((await gate(site(), { WRANGLER_COMMAND: 'deploy', npm_lifecycle_event: 'deploy' })).code, 1);
  // `npm run preview` publishes nothing, so it goes ahead either way.
  assert.equal((await gate(sample, { WRANGLER_COMMAND: 'dev' })).code, 0);

  writeFileSync(join(copy, 'dist/.tests-passed'), 'no-git\n');
  writeFileSync(join(copy, 'dist/.build-passed'), 'The build finished.\n');
  const bare = await gate(sample, { WRANGLER_COMMAND: 'deploy' });
  assert.equal(bare.code, 1, bare.out);
  assert.match(bare.out, /change "name" and "database_name" from my-event-site/);
  assert.equal((await gate(sample, { WRANGLER_COMMAND: 'versions upload' })).code, 1);
  // A deploy whose checks already ran in `npm run deploy` goes ahead.
  assert.equal((await gate(sample, { WRANGLER_COMMAND: 'deploy', npm_lifecycle_event: 'deploy' })).code, 0);
  assert.equal((await gate(site(), { WRANGLER_COMMAND: 'deploy' })).code, 0);
});

test('a deploy from a computer stops off main or with uncommitted changes, unless the hosts say so on purpose', async () => {
  git('switch', '-q', '-c', 'draft');
  try {
    const r = await check(site(), { args: ['--deploy'] });
    assert.equal(r.code, 1);
    assert.match(r.out, /on the branch "draft", not main/);
    assert.equal((await check(site(), { args: ['--deploy'], env: { DEPLOY_OUTSIDE_MAIN: '1' } })).code, 0);
    // A plain check, as `npm run build` runs it, doesn't mind the branch.
    assert.equal((await check(site())).code, 0);
  } finally {
    git('switch', '-q', 'main');
  }
  writeFileSync(join(dir, 'half-done.md'), 'a draft');
  try {
    const r = await check(site(), { args: ['--deploy'] });
    assert.equal(r.code, 1);
    assert.match(r.out, /changes that aren't committed yet: half-done\.md/);
    assert.equal((await check(site(), { args: ['--deploy'], env: { DEPLOY_OUTSIDE_MAIN: '1' } })).code, 0);
  } finally {
    rmSync(join(dir, 'half-done.md'));
  }
  // Cloudflare's GitHub deploys check their own branch instead.
  git('switch', '-q', '-c', 'live');
  try {
    assert.equal((await check(site(), { env: ci() })).code, 0);
  } finally {
    git('switch', '-q', 'main');
  }
});

test('the sample\'s text stops a deploy, but not a plain check or the demo', async () => {
  // A copy of this site with one page of the sample's text added, so the test holds in a host's own copy,
  // whose own pages no longer have any. It is marked as the sample's, as every sample page is, since the demo
  // runs only where every page is.
  const copy = copySite(mkdtempSync(join(tmpdir(), 'check-config-site-')));
  try {
    const { SAMPLE_WORDS } = await import(pathToFileURL(join(copy, 'scripts/sample-check.mjs')).href);
    const word = SAMPLE_WORDS.find((w) => !w.includes('.'));
    // A host's copy may have no pages folder at all.
    mkdirSync(join(copy, 'content/pages'), { recursive: true });
    writeFileSync(join(copy, 'content/pages/zz-leftover.md'), `---\nsample: true\ntitle: Getting there\n---\n\nStay near ${word}.\n`);
    const using = join(copy, 'scripts/check-config.mjs');
    const r = await check(site(), { args: ['--deploy'], sample: true, using });
    assert.equal(r.code, 1);
    assert.match(r.out, /The sample's made-up text is still in your site/);
    assert.ok(r.out.includes(`"${word}" in `) && r.out.includes('content/pages/zz-leftover.md'), r.out);
    assert.match(r.out, /KEEP_SAMPLE_WORDS/);
    assert.equal((await check(site(), { sample: true, using })).code, 0);
    const demo = await check(site({ name: 'kit-demo', demo: '"true"' }), { args: ['--deploy'], sample: true, using, env: ACCOUNT });
    assert.doesNotMatch(demo.out, /The sample's made-up text/);
    // Demo mode runs only on the kit's own sample, so a host's own copy stops for that instead.
    if (sampleConfig) assert.equal(demo.code, 0, demo.out);
    else assert.match(demo.out, /DEMO_MODE is "true", but event\.config\.ts holds your own event/);
    // Cloudflare's GitHub deploys run it too.
    assert.match((await check(site(), { env: ci(), sample: true, using })).out, /The sample's made-up text/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test('a site with no pages folder, which GitHub drops once its last page is deleted, still checks', async () => {
  const copy = copySite(mkdtempSync(join(tmpdir(), 'check-config-site-')));
  try {
    rmSync(join(copy, 'content/pages'), { recursive: true, force: true });
    const r = await check(site(), { using: join(copy, 'scripts/check-config.mjs') });
    assert.doesNotMatch(r.out, /ENOENT|scandir/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test('a separate config, like the demo, is checked by the same rules', async () => {
  const demo = await check(site({ name: 'kit-demo', demo: '"true"' }), { args: ['--deploy'], env: ACCOUNT });
  // Demo mode runs only on the kit's own sample, so a host's own copy stops for that instead.
  if (sampleConfig) assert.equal(demo.code, 0, demo.out);
  else assert.match(demo.out, /DEMO_MODE is "true", but event\.config\.ts holds your own event/);
  const r = await check(site({ name: 'kit-demo', db: 'other-db', demo: '"true"' }), { args: ['--deploy'], env: ACCOUNT });
  assert.equal(r.code, 1);
  assert.match(r.out, /should match "name"/);
});

test('npm run deploy runs the tests before it publishes, as Cloudflare\'s GitHub deploys do', () => {
  const { scripts } = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));
  assert.match(scripts.deploy, /^node scripts\/check-config\.mjs --deploy && npm run build && npm test && wrangler deploy$/);
});

test('the live branch publishes only what one of main\'s commits holds', async () => {
  // Merging main into live, as START-HERE has it, gives live the files of main.
  git('switch', '-q', '-C', 'live');
  try {
    assert.equal((await check(site(), { env: ci() })).code, 0);
    // A change made straight on live, like an edit on GitHub's website.
    writeFileSync(join(dir, 'straight-on-live.md'), 'an edit');
    git('add', 'straight-on-live.md');
    git('commit', '-q', '-m', 'edit on live');
    const r = await check(site(), { env: ci() });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /the live branch holds something that isn't on main/);
    assert.match(r.out, /ALLOW_LIVE_NOT_ON_MAIN/);
    const waived = await check(site(), { env: ci({ ALLOW_LIVE_NOT_ON_MAIN: '1' }) });
    assert.equal(waived.code, 0, waived.out);
    assert.match(waived.out, /skipped, because ALLOW_LIVE_NOT_ON_MAIN is 1/);
    // Once the change is on main too, the same files publish.
    git('push', '-q', 'origin', 'HEAD:main');
    assert.equal((await check(site(), { env: ci() })).code, 0);
  } finally {
    git('switch', '-q', 'main');
    git('branch', '-q', '-D', 'live');
    git('reset', '-q', '--hard', 'origin/main');
  }
});

test('a live build whose copy can\'t read main at all warns and goes on', async () => {
  const lone = mkdtempSync(join(tmpdir(), 'check-config-lone-'));
  try {
    execFileSync('git', ['init', '-q', '-b', 'live', lone]);
    execFileSync('git', ['-C', lone, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']);
    const r = await check(site(), { env: ci({ REPO_PRIVATE_CONFIRMED: '1' }), cwd: lone });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Warning: GitHub's main couldn't be read from Cloudflare's copy of the repository/);
  } finally {
    rmSync(lone, { recursive: true, force: true });
  }
});

test('a demo build or deploy stops once event.config.ts holds an event of its own', async () => {
  // The demo prints its passwords on the door, so a demo built from a host's event would show it to anyone.
  const copy = copySite(mkdtempSync(join(tmpdir(), 'check-config-site-')));
  try {
    const config = join(copy, 'event.config.ts');
    writeFileSync(config, readFileSync(config, 'utf8').replace(/^[ \t]*sample:[ \t]*true,?[ \t]*\r?\n/m, ''));
    const using = join(copy, 'scripts/check-config.mjs');
    const demo = site({ name: 'kit-demo', demo: '"true"' });
    for (const args of [[], ['--deploy']]) {
      const r = await check(demo, { args, using, env: ACCOUNT });
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /DEMO_MODE is "true", but event\.config\.ts holds your own event: the line "sample: true" is gone, or the names, events, dates or places differ from the kit's sample\..*Set DEMO_MODE to "false"/);
    }
    // The same event as a real site, with DEMO_MODE "false", isn't stopped for it.
    assert.doesNotMatch((await check(site(), { using })).out, /holds your own event/);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
});

test('the demo deploys only with its own Cloudflare account named in the environment', async () => {
  const demo = site({ name: 'kit-demo', demo: '"true"' });
  for (const env of [{}, { CLOUDFLARE_ACCOUNT_ID: 'not-an-id' }]) {
    const r = await check(demo, { args: ['--deploy'], env });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /A demo deploy needs CLOUDFLARE_ACCOUNT_ID/);
  }
  // A family's own site doesn't need it.
  assert.equal((await check(site(), { args: ['--deploy'] })).code, 0);
});

test('a name ending in -staging stops a plain check off the staging branch, and a build that names no branch', async () => {
  const staged = site({ name: 'spring-celebration-staging' });
  const plain = await check(staged);
  assert.equal(plain.code, 1, plain.out);
  assert.match(plain.out, /end in -staging, which belongs only to the staging branch, but this build is for the branch "main"/);
  assert.match(plain.out, /pick one that doesn't end in -staging/);
  const unknown = await check(staged, { env: ci({ WORKERS_CI_BRANCH: '', ALLOW_UNKNOWN_BRANCH: '1', WRANGLER_CI_OVERRIDE_NAME: 'spring-celebration-staging' }) });
  assert.equal(unknown.code, 1, unknown.out);
  assert.match(unknown.out, /this deploy is for a branch that couldn't be told/);
  git('switch', '-q', '-c', 'staging');
  try {
    assert.equal((await check(staged)).code, 0);
  } finally {
    git('switch', '-q', 'main');
    git('branch', '-q', '-D', 'staging');
  }
});

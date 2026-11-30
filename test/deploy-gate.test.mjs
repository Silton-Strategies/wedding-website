// What a deploy started outside `npm run deploy` may publish, and what wrangler.jsonc may ask Wrangler to
// take over. These fail if a bare `npx wrangler deploy` from a computer could publish a build no test ran
// on, if a deploy could quietly move a web address or a DNS record to this Worker, or if a Cloudflare
// message steers a host the wrong way.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { BUILD_PASSED, TESTS_PASSED } from '../scripts/record-tests.mjs';
import { approvalFile } from '../scripts/site-name.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
let home;

before(() => {
  home = mkdtempSync(join(tmpdir(), 'deploy-gate-'));
});
after(() => rmSync(home, { recursive: true, force: true }));

function run(using, args, { cwd = home, env = {} } = {}) {
  const child = spawn(process.execPath, [using, ...args], { cwd, env: { ...cleanEnv(), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

/** A Wrangler config with this site's own name and database, plus any settings given. */
function wrangler(name, more = {}) {
  const file = join(home, `w-${Math.random().toString(36).slice(2)}.jsonc`);
  writeFileSync(file, JSON.stringify({ name, d1_databases: [{ binding: 'DB', database_name: name, database_id: ID }], vars: { DEMO_MODE: 'false' }, ...more }));
  return file;
}

/** A Cloudflare build of the live branch, run on this folder, whose own sample the kit's tests check elsewhere. */
const cloudflare = (config, name, more = {}) => run(script, ['--config', config, '--test-without-sample-check'], { env: { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: name, REPO_PRIVATE_CONFIRMED: '1', ...more } });

test('a bare wrangler deploy from a computer publishes only a build the tests passed on', async () => {
  const copy = copySite(join(home, 'site'));
  const using = join(copy, 'scripts/check-config.mjs');
  const g = (...a) => execFileSync('git', ['-C', copy, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '-b', 'main', copy]);
  g('add', '-A');
  g('commit', '-q', '-m', 'our site');
  const head = g('rev-parse', 'HEAD');
  mkdirSync(join(copy, 'dist'), { recursive: true });
  const gate = (env = {}) => run(using, ['--from-wrangler', '--built-from', head, '--config', wrangler('spring-celebration'), '--test-without-sample-check'], { cwd: copy, env: { WRANGLER_COMMAND: 'deploy', ...env } });
  const untested = 'Nothing was published, because the kit\'s tests didn\'t run on this build, so a change that breaks the site could go live. Run npm run deploy instead';
  // `npm run build && npx wrangler deploy`, as an assistant might run it.
  const bare = await gate();
  assert.equal(bare.code, 1, bare.out);
  assert.ok(bare.out.includes(untested), bare.out);
  // npm's own name for the step doesn't stand in for the tests.
  assert.equal((await gate({ npm_lifecycle_event: 'deploy' })).code, 1);
  // Tests that ran on another commit don't count for this build.
  writeFileSync(join(copy, 'dist', TESTS_PASSED), `${'b'.repeat(40)}\n`);
  assert.ok((await gate()).out.includes(untested));
  // Tests that passed after a build that stopped partway, as on a privacy problem, don't let that build out.
  writeFileSync(join(copy, 'dist', TESTS_PASSED), `${head}\n`);
  const unfinished = await gate();
  assert.equal(unfinished.code, 1, unfinished.out);
  assert.match(unfinished.out, /Nothing was published, because the last build didn't finish\. One of its checks stopped it, like the privacy check/);
  assert.equal((await gate({ npm_lifecycle_event: 'deploy' })).code, 1);
  // With the notes the build and `npm test` leave, `npm run deploy` publishes, and a bare deploy goes on to the deploy checks.
  writeFileSync(join(copy, 'dist', BUILD_PASSED), 'The build finished.\n');
  // npm run deploy's first check approves the commit it checked, as it does before the build.
  writeFileSync(approvalFile(copy), `${head}\n`);
  const deploy = await gate({ npm_lifecycle_event: 'deploy' });
  assert.equal(deploy.code, 0, deploy.out);
  assert.ok(!(await gate()).out.includes(untested));
  // Wrangler's local test server publishes nothing, so it needs no tests.
  rmSync(join(copy, 'dist', TESTS_PASSED));
  assert.equal((await gate({ WRANGLER_COMMAND: 'dev' })).code, 0);
});

test('a custom domain in wrangler.jsonc stops every deploy, and routes stop a staging Worker\'s', async () => {
  const domain = await cloudflare(wrangler('spring-celebration', { routes: [{ pattern: 'event.example.com', custom_domain: true }] }), 'spring-celebration');
  assert.equal(domain.code, 1, domain.out);
  assert.match(domain.out, /"event\.example\.com" is listed as a custom domain\. A deploy from Cloudflare or from an AI assistant would move it to this Worker from any other Worker and replace a DNS record already there, without asking/);
  assert.match(domain.out, /A domain that already reaches your site keeps working, and a new one is added in the Cloudflare dashboard/);
  // The singular "route" setting counts too.
  assert.equal((await cloudflare(wrangler('spring-celebration', { route: { pattern: 'event.example.com', custom_domain: true } }), 'spring-celebration')).code, 1);
  // A plain check, as `npm run build` runs it away from Cloudflare, doesn't publish, so it doesn't stop.
  assert.equal((await run(script, ['--config', wrangler('spring-celebration', { routes: [{ pattern: 'event.example.com', custom_domain: true }] })])).code, 0);
  // A zone route Wrangler refuses to take from another Worker by itself, so a live site may keep one.
  const zone = await cloudflare(wrangler('spring-celebration', { routes: [{ pattern: 'event.example.com/*', zone_name: 'example.com' }] }), 'spring-celebration');
  assert.equal(zone.code, 0, zone.out);
  // The staging Worker may have no routes at all, since its branch carries main's wrangler.jsonc.
  const staging = await cloudflare(wrangler('spring-celebration-staging', { routes: [{ pattern: 'event.example.com/*', zone_name: 'example.com' }] }), 'spring-celebration-staging', { WORKERS_CI_BRANCH: 'staging' });
  assert.equal(staging.code, 1, staging.out);
  assert.match(staging.out, /"routes" is set for the staging Worker spring-celebration-staging, so its deploy would try to put the staging site on your live site's own web address/);
  assert.equal((await cloudflare(wrangler('spring-celebration-staging'), 'spring-celebration-staging', { WORKERS_CI_BRANCH: 'staging' })).code, 0);
});

test('a Worker name that differs on Cloudflare is fixed in the dashboard first, away from family names', async () => {
  const r = await cloudflare(wrangler('spring-celebration'), 'levy-family-mitzvah');
  assert.equal(r.code, 1);
  assert.match(r.out, /Cloudflare is building the Worker "levy-family-mitzvah", but .* says "name": "spring-celebration"\. The Worker's name becomes part of the site's public workers\.dev address, so it should hold no family names\. The safer fix is in the Cloudflare dashboard: rename the Worker "levy-family-mitzvah" to spring-celebration/);
  // The kit's placeholder is never the name to keep.
  const placeholder = await cloudflare(wrangler('my-event-site'), 'levy-family-mitzvah');
  assert.match(placeholder.out, /Pick a name like spring-celebration/);
  assert.doesNotMatch(placeholder.out, /Worker named my-event-site/);
});

test('DEPLOY_OUTSIDE_MAIN on Cloudflare is named as doing nothing, not as a check turned off', async () => {
  const r = await cloudflare(wrangler('spring-celebration'), 'spring-celebration', { DEPLOY_OUTSIDE_MAIN: '1' });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /The variable DEPLOY_OUTSIDE_MAIN is set, but it does nothing on Cloudflare/);
  assert.doesNotMatch(r.out, /DEPLOY_OUTSIDE_MAIN \(/);
});

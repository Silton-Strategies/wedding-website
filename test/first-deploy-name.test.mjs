// Wrangler connects a first deploy, one with no database_id yet, to any database in the Cloudflare account with
// the same database_name, and replaces any Worker of the same name, without asking. So before the first
// `npm run deploy`, the deploy check asks Wrangler whether the account already has either. These fail if another
// site of the same name could be taken over, or if the check stops a deploy, or goes quiet, when Wrangler can't
// say. Wrangler is a stand-in here, so nothing reaches Cloudflare.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { githubStub } from './support/github-stub.mjs';
import { cleanEnv, siteRoot } from './support/site-copy.mjs';
import { approvalFile } from '../scripts/site-name.mjs';

const REPO = 'example-family/garden-party';
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
let home;
let site;
let dir;
let github;
let fake;

/** What the stand-in Wrangler answers: whether it's signed in, and which databases and Workers the account has. */
const answer = (a) => writeFileSync(join(fake, 'answers.json'), JSON.stringify({ signedIn: true, databases: [], workers: [], ...a }));
const calls = () => (existsSync(join(fake, 'calls.log')) ? readFileSync(join(fake, 'calls.log'), 'utf8').trim().split('\n').filter(Boolean) : []);
const config = (more = '') => {
  const file = join(home, 'wrangler.jsonc');
  writeFileSync(file, `{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party"${more} }], "vars": { "DEMO_MODE": "false" } }`);
  return file;
};

before(async () => {
  home = mkdtempSync(join(tmpdir(), 'first-deploy-'));
  // A copy of the site whose packages are the real ones, apart from Wrangler.
  site = join(home, 'kit');
  const skip = new Set(['node_modules', 'dist', '.astro', '.wrangler', '.git', '.dev.vars']);
  cpSync(siteRoot, site, { recursive: true, filter: (src) => !skip.has(relative(siteRoot, src).split(sep)[0]) });
  const packages = join(siteRoot, 'node_modules');
  mkdirSync(join(site, 'node_modules'));
  for (const name of existsSync(packages) ? readdirSync(packages) : []) {
    if (name === 'wrangler' || name.startsWith('.') || !statSync(join(packages, name)).isDirectory()) continue;
    // A junction, which Windows lets anyone make. Other systems ignore the type.
    symlinkSync(join(packages, name), join(site, 'node_modules', name), 'junction');
  }
  fake = join(site, 'node_modules', 'wrangler');
  mkdirSync(join(fake, 'bin'), { recursive: true });
  writeFileSync(join(fake, 'package.json'), '{ "name": "wrangler", "version": "0.0.0" }');
  // The deploy check compares node_modules with package-lock.json, so the copy's lockfile names the stand-in.
  const lock = JSON.parse(readFileSync(join(site, 'package-lock.json'), 'utf8'));
  for (const key of Object.keys(lock.packages)) if (key.startsWith('node_modules/wrangler/')) delete lock.packages[key];
  lock.packages['node_modules/wrangler'] = { version: '0.0.0' };
  writeFileSync(join(site, 'package-lock.json'), JSON.stringify(lock, null, 2));
  writeFileSync(join(fake, 'bin', 'wrangler.js'), `
const { appendFileSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const args = process.argv.slice(2);
appendFileSync(join(__dirname, '..', 'calls.log'), args.join(' ') + '\\n');
const a = JSON.parse(readFileSync(join(__dirname, '..', 'answers.json'), 'utf8'));
const fail = (text) => { process.stderr.write('\\u2718 [ERROR] ' + text + '\\n'); process.exit(1); };
if (!a.signedIn) fail("In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN environment variable for wrangler to work.");
const named = /"account_id"/.test(readFileSync(args[args.indexOf('--config') + 1], 'utf8'));
if (a.manyAccounts && !named) fail('More than one account available but unable to select one in non-interactive mode. Please set the appropriate \`account_id\` in your Wrangler configuration file or assign it to the \`CLOUDFLARE_ACCOUNT_ID\` environment variable. Available accounts are (\`<name>\`: \`<account_id>\`):\\n  \`Our own\`: \`' + 'a'.repeat(32) + '\`\\n  \`A team\`: \`' + 'b'.repeat(32) + '\`');
if (args[0] === 'd1' && args[1] === 'list') console.log(JSON.stringify(a.databases.map((name, i) => ({ uuid: '00000000-0000-4000-8000-00000000000' + i, name })), null, 2));
else if (args[0] === 'deployments' && args[1] === 'list') {
  const name = args[args.indexOf('--name') + 1];
  if (a.workers.includes(name)) console.log('[]');
  else fail('A request to the Cloudflare API (/accounts/' + 'f'.repeat(32) + '/workers/scripts/' + name + '/deployments) failed.\\n\\n  This Worker does not exist on your account. [code: 10007]');
} else fail('unexpected command');
`);
  // A private copy on GitHub and a folder cloned from it, on main with everything pushed.
  const remote = join(home, 'github.com', `${REPO}.git`);
  mkdirSync(remote, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  dir = join(home, 'site');
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { stdio: 'ignore' });
  git('remote', 'add', 'origin', remote);
  git('commit', '-q', '--allow-empty', '-m', 'start');
  git('push', '-q', 'origin', 'main');
  github = await githubStub();
});
after(() => {
  github.close();
  rmSync(home, { recursive: true, force: true });
});

function deploy(file, env = { npm_lifecycle_event: 'deploy' }) {
  rmSync(join(fake, 'calls.log'), { force: true });
  const child = spawn(process.execPath, [join(site, 'scripts/check-config.mjs'), '--test-without-sample-check', '--deploy', '--config', file], { cwd: dir, env: { ...cleanEnv(github.env), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

test('a first deploy goes on when the account has nothing of the site\'s name, and asks about this site\'s own config', async () => {
  answer({ databases: ['another-party'], workers: ['another-party'] });
  const r = await deploy(config());
  assert.equal(r.code, 0, r.out);
  assert.equal(calls().length, 2, calls().join('\n'));
  for (const call of calls()) assert.ok(call.includes(`--config ${join(home, 'wrangler.jsonc')}`), call);
});

test('a first deploy stops when the account already has a database of the site\'s name, and says how to use it if it\'s this site\'s own', async () => {
  answer({ databases: ['garden-party'], workers: ['garden-party'] });
  const r = await deploy(config());
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /already has a Worker and a D1 database named garden-party/);
  assert.match(r.out, /pick a new name for this one/);
  assert.match(r.out, /npx wrangler d1 info garden-party --json/);
  // Once the database's id is there, nothing is asked, since the deploy then uses that database by its id.
  const known = await deploy(config(`, "database_id": "${ID}"`));
  assert.equal(known.code, 0, known.out);
  assert.equal(calls().length, 0, calls().join('\n'));
});

test('a first deploy stops on a Worker of the site\'s name, unless EXISTING_NAME_CONFIRMED says it\'s this site\'s own', async () => {
  answer({ workers: ['garden-party'] });
  const r = await deploy(config());
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /already has a Worker named garden-party/);
  assert.match(r.out, /replace that Worker/);
  assert.match(r.out, /EXISTING_NAME_CONFIRMED=1(?:&&)? npm run deploy/);
  // The account's id that Wrangler's error held isn't printed.
  assert.doesNotMatch(r.out, /f{32}/);
  const confirmed = await deploy(config(), { npm_lifecycle_event: 'deploy', EXISTING_NAME_CONFIRMED: '1' });
  assert.equal(confirmed.code, 0, confirmed.out);
  assert.match(confirmed.out, /Warning: Nothing checked whether your Cloudflare account already has a database or Worker named garden-party, because EXISTING_NAME_CONFIRMED is 1/);
});

test('when Wrangler isn\'t signed in, a first deploy goes on and says what wasn\'t checked', async () => {
  answer({ signedIn: false, databases: ['garden-party'] });
  const r = await deploy(config());
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Warning: Nothing checked whether your Cloudflare account already has a database or Worker named garden-party, because Wrangler isn't signed in/);
  assert.match(r.out, /npx wrangler login/);
});

test('a first deploy stops when Wrangler can reach more than one account and wrangler.jsonc names none, and says to add account_id', async () => {
  answer({ manyAccounts: true });
  const r = await deploy(config());
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Nothing was published, because this computer is signed in to more than one Cloudflare account, and wrangler\.jsonc doesn't say which one this site uses/);
  assert.match(r.out, /npx wrangler whoami/);
  assert.match(r.out, /"account_id"/);
  assert.match(r.out, /The ID isn't a secret/);
  assert.doesNotMatch(r.out, /Warning: Nothing checked/);
  // The accounts' IDs that Wrangler listed aren't printed.
  assert.doesNotMatch(r.out, /a{32}|b{32}/);
  // With the account named, Wrangler asks that account, and the deploy goes on.
  const file = join(home, 'wrangler.jsonc');
  writeFileSync(file, `{ "name": "garden-party", "account_id": "${'c'.repeat(32)}", "d1_databases": [{ "binding": "DB", "database_name": "garden-party" }], "vars": { "DEMO_MODE": "false" } }`);
  const named = await deploy(file);
  assert.equal(named.code, 0, named.out);
  assert.equal(calls().length, 2, calls().join('\n'));
  // A check that passed writes down the commit it approved, for the check Wrangler runs at the deploy's end.
  assert.equal(readFileSync(approvalFile(dir), 'utf8').trim(), execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim());
  // An account_id that isn't one stops before anything is asked.
  writeFileSync(file, `{ "name": "garden-party", "account_id": "our-account", "d1_databases": [{ "binding": "DB", "database_name": "garden-party" }], "vars": { "DEMO_MODE": "false" } }`);
  const wrong = await deploy(file);
  assert.equal(wrong.code, 1, wrong.out);
  assert.match(wrong.out, /"account_id" isn't a Cloudflare Account ID/);
  // A check that stopped takes the older approval away.
  assert.equal(existsSync(approvalFile(dir)), false);
});

test('only npm run deploy asks Cloudflare, so the deploy check run any other way, as in the tests, asks nothing', async () => {
  answer({ databases: ['garden-party'] });
  const r = await deploy(config(), {});
  assert.equal(r.code, 0, r.out);
  assert.equal(calls().length, 0, calls().join('\n'));
});

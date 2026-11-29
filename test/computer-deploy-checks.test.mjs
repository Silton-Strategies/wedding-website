// What `npm run deploy` checks about the folder on a host's own computer, beyond its branch and GitHub's main:
// files a computer's own Git settings hide, files that only look changed because of Windows line endings, a
// folder Git refuses to open, a site that publishes from the live branch on Cloudflare, one command for every
// stop a host may pass on purpose, and GitHub's SSH address over port 443. Each test fails if a deploy would
// publish something GitHub doesn't hold, or stop a host with wrong or partial advice.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, linkSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubStub } from './support/github-stub.mjs';
import { cleanEnv } from './support/site-copy.mjs';
import { buildSource } from '../scripts/site-name.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const REPO = 'example-family/garden-party';
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
const windows = process.platform === 'win32';
let home;
let dir;
let remote;
let configFile;
let github;
const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { stdio: 'ignore' });
const gitOut = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
/** The terminal's Git refusing to reach the copy on "GitHub", at the same address. */
const offline = (...more) => {
  const keys = ['protocol.file.allow', ...more];
  return Object.fromEntries([['GIT_CONFIG_COUNT', String(keys.length)], ...keys.flatMap((k, i) => [[`GIT_CONFIG_KEY_${i}`, k], [`GIT_CONFIG_VALUE_${i}`, 'never']])]);
};
/** Node flags that make the deploy check read as running on another system. */
const as = (platform) => ['--import', `data:text/javascript,Object.defineProperty(process,"platform",{value:"${platform}"})`];

before(async () => {
  home = mkdtempSync(join(tmpdir(), 'computer-deploy-'));
  remote = join(home, 'github.com', `${REPO}.git`);
  mkdirSync(remote, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  dir = join(home, 'site');
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  git('remote', 'add', 'origin', remote);
  writeFileSync(join(dir, '.gitattributes'), '* text=auto eol=lf\n');
  mkdirSync(join(dir, 'content', 'pages'), { recursive: true });
  writeFileSync(join(dir, 'content', 'pages', 'travel.md'), '---\ntitle: Travel\n---\nThe train is easiest.\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'start');
  git('push', '-q', 'origin', 'main');
  configFile = join(home, 'wrangler.jsonc');
  writeFileSync(configFile, `{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
  github = await githubStub();
});
after(() => {
  github.close();
  rmSync(home, { recursive: true, force: true });
});

function deploy({ env = {}, node = [] } = {}) {
  const base = cleanEnv(github.env);
  if ('PATH' in env) for (const k of Object.keys(base)) if (k.toUpperCase() === 'PATH') delete base[k];
  const child = spawn(process.execPath, [...node, script, '--test-without-sample-check', '--deploy', '--config', configFile], { cwd: dir, env: { ...base, ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

test('a folder that matches GitHub\'s main deploys', async () => {
  const r = await deploy();
  assert.equal(r.code, 0, r.out);
});

test('a page the computer\'s own Git settings hide still counts as not committed, for the deploy and for the build', async () => {
  // Settings a host may have from another project: untracked files left out of git status, and drafts ignored.
  const settings = join(home, 'host-gitconfig');
  const ignore = join(home, 'host-ignore');
  writeFileSync(ignore, '*-draft.md\n');
  writeFileSync(settings, `[status]\n\tshowUntrackedFiles = no\n[core]\n\texcludesFile = ${ignore.replace(/\\/g, '/')}\n`);
  const page = join(dir, 'content', 'pages', 'menu-draft.md');
  const other = join(dir, 'content', 'pages', 'gifts.md');
  writeFileSync(page, '---\ntitle: Menu\n---\nNot on GitHub.\n');
  writeFileSync(other, '---\ntitle: Gifts\n---\nNot on GitHub either.\n');
  const was = process.env.GIT_CONFIG_GLOBAL;
  try {
    const r = await deploy({ env: { GIT_CONFIG_GLOBAL: settings } });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /changes that aren't committed yet: .*content\/pages\/menu-draft\.md/);
    assert.match(r.out, /changes that aren't committed yet: .*content\/pages\/gifts\.md/);
    process.env.GIT_CONFIG_GLOBAL = settings;
    assert.match(buildSource(dir) ?? '', /-dirty$/);
  } finally {
    if (was === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = was;
    rmSync(page);
    rmSync(other);
  }
  assert.doesNotMatch(buildSource(dir) ?? '', /-dirty$/);
});

test('a page saved again with Windows line endings and nothing else changed doesn\'t stop the deploy', async () => {
  const page = join(dir, 'content', 'pages', 'travel.md');
  try {
    writeFileSync(page, '---\r\ntitle: Travel\r\n---\r\nThe train is easiest.\r\n');
    const same = await deploy();
    assert.equal(same.code, 0, `${gitOut('status', '--porcelain')}\n${same.out}`);
    // A real change saved the same way still stops it.
    writeFileSync(page, '---\r\ntitle: Travel\r\n---\r\nThe bus is easiest.\r\n');
    const changed = await deploy();
    assert.equal(changed.code, 1, changed.out);
    assert.match(changed.out, /changes that aren't committed yet: content\/pages\/travel\.md/);
  } finally {
    git('checkout', '-q', '--', 'content/pages/travel.md');
  }
});

test('a site that publishes from the live branch on Cloudflare doesn\'t deploy from a computer unless that\'s confirmed', async () => {
  git('push', '-q', 'origin', 'main:live');
  try {
    const r = await deploy();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /This site publishes from the live branch on Cloudflare/);
    assert.match(r.out, /merge main into live on GitHub/);
    assert.match(r.out, /DEPLOY_FROM_COMPUTER=1(?:&&)? npm run deploy/);
    const confirmed = await deploy({ env: { DEPLOY_FROM_COMPUTER: '1' } });
    assert.equal(confirmed.code, 0, confirmed.out);
    assert.match(confirmed.out, /Warning: This site publishes from the live branch on Cloudflare.*Going on because DEPLOY_FROM_COMPUTER is 1/);
    // GitHub out of reach, and the branch known only from the last fetch, still stops it.
    git('fetch', '-q', 'origin');
    const unreachable = await deploy({ env: { ...offline(), DEPLOY_OUTSIDE_MAIN: '1' } });
    assert.equal(unreachable.code, 1, unreachable.out);
    assert.match(unreachable.out, /This site publishes from the live branch on Cloudflare/);
  } finally {
    git('push', '-q', 'origin', '--delete', 'live');
  }
});

test('a deploy that stops on several checks a host may pass on purpose gives one command for all of them', async () => {
  // GitHub out of reach for Git and for its website, with no recent fetch to compare with instead.
  github.answers.set(REPO, { git: 'down', api: 503 });
  rmSync(join(dir, '.git', 'FETCH_HEAD'), { force: true });
  try {
    for (const [platform, command] of [
      ['darwin', '`DEPLOY_OUTSIDE_MAIN=1 REPO_PRIVATE_CONFIRMED=1 npm run deploy`'],
      ['win32', '`cmd /c "set DEPLOY_OUTSIDE_MAIN=1&& set REPO_PRIVATE_CONFIRMED=1&& npm run deploy"` (in Command Prompt or PowerShell)'],
    ]) {
      const r = await deploy({ env: { ...offline(), TEMP: tmpdir(), TMP: tmpdir() }, node: as(platform) });
      assert.equal(r.code, 1, r.out);
      assert.ok(r.out.includes(`To pass all 2 of the checks above that name a variable, on purpose and in one run, run it as ${command}.`), `${platform}: ${r.out}`);
    }
    const both = await deploy({ env: { ...offline(), DEPLOY_OUTSIDE_MAIN: '1', REPO_PRIVATE_CONFIRMED: '1' } });
    assert.equal(both.code, 0, both.out);
    // One stop offers one command, and no second line repeats it.
    const one = await deploy({ env: { ...offline(), REPO_PRIVATE_CONFIRMED: '1' } });
    assert.equal(one.code, 1, one.out);
    assert.doesNotMatch(one.out, /To pass all/);
  } finally {
    github.answers.delete(REPO);
  }
});

test('GitHub\'s SSH address over port 443 is read as GitHub, so the deploy still asks whether the copy is private', async () => {
  // Written in parts, so the privacy check doesn't read the address's user name and host as an email address.
  const user = 'git';
  git('remote', 'set-url', 'origin', `ssh://${user}@ssh.github.com:443/${REPO}.git`);
  try {
    const asked = github.asked.git;
    // Git is kept off the network, so nothing is sent to GitHub's real SSH address.
    const r = await deploy({ env: { ...offline('protocol.ssh.allow'), DEPLOY_OUTSIDE_MAIN: '1' } });
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /isn’t on github\.com/);
    assert.ok(github.asked.git > asked, 'GitHub was asked whether the copy is private');
  } finally {
    git('remote', 'set-url', 'origin', remote);
  }
});

// Only a git made as a script can say this here, and Windows runs a git only as a program.
test('a folder Git refuses to open as someone else\'s gets Git\'s own way past, not the Download ZIP advice', { skip: windows && 'a git that answers like this can only be made as a script outside Windows' }, async () => {
  const bin = join(home, 'refusing-git');
  mkdirSync(bin, { recursive: true });
  try {
    linkSync(process.execPath, join(bin, 'node'));
  } catch {
    try {
      symlinkSync(process.execPath, join(bin, 'node'));
    } catch {
      copyFileSync(process.execPath, join(bin, 'node'));
    }
  }
  const at = '/Volumes/USB/garden-party';
  writeFileSync(join(bin, 'git'), `#!/bin/sh\nprintf "fatal: detected dubious ownership in repository at '${at}'\\nTo add an exception for this directory, call:\\n\\n\\tgit config --global --add safe.directory ${at}\\n" >&2\nexit 128\n`, { mode: 0o755 });
  for (const env of [{}, { DEPLOY_OUTSIDE_MAIN: '1', REPO_PRIVATE_CONFIRMED: '1' }]) {
    const r = await deploy({ env: { PATH: bin, ...env } });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /Git won't open this folder/);
    assert.ok(r.out.includes(`\`git config --global --add safe.directory ${at}\``), r.out);
    assert.doesNotMatch(r.out, /Download ZIP|no git remote named origin/);
  }
});

test('a deploy from the staging branch isn\'t told to merge it into main, and a stop with no way past holds back the command for all', async () => {
  // GitHub's website doesn't answer, so the private check is one stop a host may pass on purpose.
  github.answers.set(REPO, { git: 'down', api: 503 });
  git('switch', '-q', '-c', 'staging');
  writeFileSync(join(dir, 'content', 'pages', 'travel.md'), '---\ntitle: Travel\n---\nThe bus is easiest.\n');
  git('commit', '-q', '-am', 'a change on staging');
  try {
    const r = await deploy();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /This folder is on the staging branch\. That branch publishes only through Cloudflare's staging Worker, and it is never merged into main or live/);
    assert.match(r.out, /as the staging branch always does\. It is never merged into main/);
    assert.doesNotMatch(r.out, /into main first|Merge your change into main/);
    // Being ahead of GitHub's main has no way past, so the command for both variables alone wouldn't pass.
    assert.match(r.out, /Once the other thing above is fixed, which no variable gets past: to pass all 2 of the checks above that name a variable/);
    assert.doesNotMatch(r.out, /^To pass all/m);
  } finally {
    git('switch', '-q', 'main');
    git('branch', '-q', '-D', 'staging');
    github.answers.delete(REPO);
  }
});

test('a Git whose own settings file is broken is told to fix that file, not to install the Mac\'s developer tools', async () => {
  const settings = join(home, 'broken-gitconfig');
  writeFileSync(settings, '[core\n\tautocrlf = \n');
  const r = await deploy({ env: { GIT_CONFIG_GLOBAL: settings, REPO_PRIVATE_CONFIRMED: '1' } });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Git is installed, but it can't read one of its own settings files/);
  assert.ok(r.out.includes(settings.replace(/\\/g, '/')) || r.out.includes(settings), r.out);
  assert.match(r.out, /fix or remove the line Git names/);
  assert.doesNotMatch(r.out, /xcode-select|Download ZIP/);
});

// Mistakes a host makes while setting up, often in a plain text editor or on GitHub's website: curly quote
// marks, a page's settings the build can't read, a .dev.vars saved the wrong way, a year typed wrong, a
// wrangler.jsonc with a missing comma on Cloudflare, and a network that blocks GitHub. Each test fails if the
// check gives wrong advice, buries the cause under a long error, or lets a deploy through it can't vouch for.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { githubStub } from './support/github-stub.mjs';
import { copySite, cleanEnv } from './support/site-copy.mjs';

const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
const REPO = 'example-family/spring-party';
let home;
let site;
let github;
let config;

before(async () => {
  home = mkdtempSync(join(tmpdir(), 'setup-mistakes-'));
  site = copySite(join(home, 'site'));
  // The site's own settings, kept to be read by the changed copies below.
  copyFileSync(join(site, 'event.config.ts'), join(site, 'own-config.ts'));
  config = join(home, 'wrangler.jsonc');
  writeFileSync(config, `{ "name": "spring-party", "d1_databases": [{ "binding": "DB", "database_name": "spring-party", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
  github = await githubStub();
});
after(() => {
  github.close();
  rmSync(home, { recursive: true, force: true });
});

function check(args = [], { cwd = site, env = {} } = {}) {
  // The sample's own pages hold the sample's words on purpose, so the sample check is left out.
  const child = spawn(process.execPath, [join(site, 'scripts/check-config.mjs'), '--test-without-sample-check', ...args], { cwd, env: { ...cleanEnv(github.env), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}
const ownConfig = () => copyFileSync(join(site, 'own-config.ts'), join(site, 'event.config.ts'));

test('curly quote marks around words get advice about curly quotes, and an apostrophe gets its own', async () => {
  try {
    writeFileSync(join(site, 'event.config.ts'), "export default {\n  siteName: ‘Our spring party’,\n};\n");
    const curly = await check();
    assert.equal(curly.code, 1, curly.out);
    assert.match(curly.out, /start or end with curly quote marks \(‘ ’ or “ ”\) where straight ones \(' or "\) belong/);
    assert.doesNotMatch(curly.out, /Type a curly apostrophe/);
    // GitHub's website keeps quote marks straight only on a computer, so the phone setting is named too.
    assert.match(curly.out, /on GitHub's website on a computer, which keep them straight\. An iPhone or iPad keyboard types curly ones even on GitHub's website, unless Smart Punctuation is off/);
    writeFileSync(join(site, 'event.config.ts'), "export default {\n  siteName: 'Lee and Morgan's party',\n};\n");
    const apostrophe = await check();
    assert.equal(apostrophe.code, 1, apostrophe.out);
    assert.match(apostrophe.out, /Type a curly apostrophe \(’\) instead/);
  } finally {
    ownConfig();
  }
  const quoted = join(home, 'curly-wrangler.jsonc');
  writeFileSync(quoted, '{ “name”: “spring-party” }');
  const r = await check(['--config', quoted]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /It has curly quote marks \(“ or ”\), which an editor like TextEdit, Word or Notes, or an iPhone or iPad keyboard with Smart Punctuation on, types/);
});

test('a page\'s settings the build can\'t read stop the check with the file and line, in plain words', async () => {
  const pages = join(site, 'content/pages');
  mkdirSync(pages, { recursive: true });
  const page = join(pages, 'zz-settings.md');
  try {
    // A page as the site already has it reads fine.
    assert.doesNotMatch((await check()).out, /settings at the top of the page can't be read/);
    writeFileSync(page, '---\ntitle: Getting there\nfor: [friday-night\n---\n\nThe words.\n');
    const open = await check();
    assert.equal(open.code, 1, open.out);
    assert.match(open.out, /content\/pages\/zz-settings\.md, near line \d+: the settings at the top of the page can't be read/);
    assert.match(open.out, /needs its closing \]/);
    writeFileSync(page, '\n---\ntitle: Getting there\n  for: [friday-night]\n---\n\nThe words.\n');
    const indented = await check();
    assert.equal(indented.code, 1, indented.out);
    // The settings start on line 2 here, after a blank line, and the mistake is at the title or the line under it.
    assert.match(indented.out, /zz-settings\.md, near line [34]: /);
    assert.match(indented.out, /with no spaces or tabs before it/);
  } finally {
    rmSync(page, { force: true });
  }
});

test('a .dev.vars saved as Unicode, or with a space after its name, is pointed out', async () => {
  const devVars = join(site, '.dev.vars');
  try {
    writeFileSync(devVars, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('GUEST_PASSWORD="made-up"\n', 'utf16le')]));
    const unicode = await check();
    assert.match(unicode.out, /Warning: \.dev\.vars is saved as Unicode \(UTF-16\)/);
    rmSync(devVars);
    // Windows doesn't let a file name end in a space.
    if (process.platform !== 'win32') {
      writeFileSync(`${devVars} `, 'GUEST_PASSWORD="made-up"\n');
      const spaced = await check();
      assert.match(spaced.out, /Warning: There is a file named "\.dev\.vars ", with a space in its name/);
    }
  } finally {
    for (const f of readdirSync(site).filter((n) => n.trim() === '.dev.vars')) rmSync(join(site, f));
  }
});

test('a deploy warns, and goes on, when every event is on a day that has passed', async () => {
  const moved = (year) => `import own from './own-config.ts';\nexport default { ...own, rsvpBy: '${year}-01-01', events: own.events.map((e) => ({ ...e, date: '${year}-01-02' })) };\n`;
  try {
    writeFileSync(join(site, 'event.config.ts'), moved(2001));
    const past = await check(['--deploy', '--config', config]);
    assert.match(past.out, /Warning: Every event in event\.config\.ts is on a day that has already passed \(the last one is on 2001-01-02\)/);
    assert.match(past.out, /like 2025 for 2027/);
    // It's a warning, never one of the things to fix.
    assert.doesNotMatch(past.out.slice(past.out.indexOf('to fix:')), /already passed/);
    writeFileSync(join(site, 'event.config.ts'), moved(2999));
    assert.doesNotMatch((await check(['--deploy', '--config', config])).out, /already passed/);
  } finally {
    ownConfig();
  }
});

test('on Cloudflare, a wrangler.jsonc that can\'t be read gets only its own problem, not advice about its contents', async () => {
  const broken = join(home, 'broken-wrangler.jsonc');
  writeFileSync(broken, `{ "name": "spring-party", "d1_databases": [{ "binding": "DB", "database_name": "spring-party" "database_id": "${ID}" }] }`);
  const r = await check(['--config', broken], { cwd: home, env: { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: 'spring-party' } });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /broken-wrangler\.jsonc: couldn't be read/);
  assert.doesNotMatch(r.out, /add the "database_id"/);
  assert.doesNotMatch(r.out, /"name": "undefined"|named undefined|delete "spring-party"/);
});

test('when Git gets no answer and GitHub\'s API says 404, the deploy can\'t tell private from blocked, and stops', async () => {
  const remote = join(home, 'github.com', `${REPO}.git`);
  mkdirSync(remote, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  const dir = join(home, 'clone');
  const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { stdio: 'ignore' });
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  git('remote', 'add', 'origin', remote);
  git('commit', '-q', '--allow-empty', '-m', 'start');
  git('push', '-q', 'origin', 'main');
  github.answers.set(REPO, { git: 'down', api: 404 });
  try {
    const ci = { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: 'spring-party' };
    const r = await check(['--config', config], { cwd: dir, env: ci });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /Nothing was published, because GitHub didn't say whether this repository is private \(Git got no answer, and GitHub's API answered 404/);
    assert.match(r.out, /REPO_PRIVATE_CONFIRMED/);
    const ok = await check(['--config', config], { cwd: dir, env: { ...ci, REPO_PRIVATE_CONFIRMED: '1' } });
    assert.equal(ok.code, 0, ok.out);
    assert.match(ok.out, /Going on because REPO_PRIVATE_CONFIRMED is 1\. A public answer would still stop the deploy/);
    // When Git does answer, a 404 from the API is the private repository it says it is.
    github.answers.set(REPO, { git: 'private', api: 404 });
    assert.equal((await check(['--config', config], { cwd: dir, env: ci })).code, 0);
  } finally {
    github.answers.delete(REPO);
  }
});

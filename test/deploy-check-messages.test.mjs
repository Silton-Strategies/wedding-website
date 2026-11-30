// What the setup checks tell a host to type, and what they warn about, on each kind of computer and on
// Cloudflare. These fail if a KEEP_SAMPLE_WORDS typed with quote marks stops matching again, if a way past is
// shown in a form the host's terminal can't run, if a page with the wrong file ending is skipped with no word,
// if Cloudflare's build is told to remove the database id it can't do without, or if a Node that can't read
// the site's files gets past the version check.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { SAMPLE_WORDS, SAMPLE_NAMES, SAMPLE_FILES, STAND_IN_HOSTS } from '../scripts/sample-check.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
let home;
let copy;
let files;
/** One of the sample's made-up places, which a deploy names and offers to keep (scripts/sample-check.mjs). */
const word = SAMPLE_WORDS.find((w) => /^[A-Z][a-z]+$/.test(w) && !SAMPLE_NAMES.includes(w) && !SAMPLE_FILES.includes(w) && !STAND_IN_HOSTS.includes(w));
const as = (platform) => ['--import', `data:text/javascript,Object.defineProperty(process,"platform",{value:"${platform}"})`];

before(() => {
  home = mkdtempSync(join(tmpdir(), 'deploy-messages-'));
  files = join(home, 'files');
  mkdirSync(files);
  // A host's own copy, whatever its pages hold, with one page that names the sample's place.
  copy = copySite(join(home, 'site'));
  mkdirSync(join(copy, 'content/pages'), { recursive: true });
  writeFileSync(join(copy, 'content/pages/zz-sample-place.md'), `---\ntitle: Getting there\n---\n\nThe party is at ${word}.\n`);
});
after(() => rmSync(home, { recursive: true, force: true }));

function run(args, { cwd = home, env = {}, node = [] } = {}) {
  const child = spawn(process.execPath, [...node, ...args], { cwd, env: { ...cleanEnv(), MSYSTEM: '', TEMP: tmpdir(), TMP: tmpdir(), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}
const inCopy = (args, opts = {}) => run([join(copy, 'scripts/check-config.mjs'), ...args], opts);

test('KEEP_SAMPLE_WORDS keeps a word typed with straight or curly quote marks around it', async () => {
  const named = new RegExp(`"${word}" in [^\\n]*content/pages/zz-sample-place\\.md`);
  assert.match((await inCopy(['--deploy'])).out, named);
  for (const keep of [`"${word}"`, `“${word}”`, `'${word}'`, ` "Ashgrove,${word}" `]) {
    const r = await inCopy(['--deploy'], { env: { KEEP_SAMPLE_WORDS: keep } });
    assert.doesNotMatch(r.out, named, keep);
  }
});

test('the way to keep a sample word is shown for the terminal or the dashboard it is typed in', async () => {
  const mac = await inCopy(['--deploy'], { node: as('darwin') });
  assert.match(mac.out, /To keep (?:it|them) for one deploy, run it as `KEEP_SAMPLE_WORDS=[^`]+ npm run deploy`\./);
  const windows = await inCopy(['--deploy'], { node: as('win32') });
  assert.match(windows.out, /run it as `cmd \/c "set KEEP_SAMPLE_WORDS=[^"&]+&& npm run deploy"` \(in Command Prompt or PowerShell\)/);
  const gitBash = await inCopy(['--deploy'], { node: as('win32'), env: { MSYSTEM: 'MINGW64' } });
  assert.match(gitBash.out, /run it as `KEEP_SAMPLE_WORDS=[^`]+ npm run deploy` \(in Git Bash\)/);
  assert.doesNotMatch(gitBash.out, /cmd \/c/);
  const cloudflare = await inCopy([], { env: { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live' } });
  assert.match(cloudflare.out, /On Cloudflare, add it under your Worker's Settings, Build, Variables and secrets, with the name KEEP_SAMPLE_WORDS and the value [^\s]+, with no quote marks\./);
});

test('in Git Bash on Windows, a way past is given in the form Git Bash runs', async () => {
  const dir = join(home, 'draft');
  execFileSync('git', ['init', '-q', '-b', 'draft', dir]);
  execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'start']);
  const config = join(files, 'draft.jsonc');
  writeFileSync(config, '{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "0123abcd-4567-89ab-cdef-0123456789ab" }], "vars": { "DEMO_MODE": "false" } }');
  const args = [script, '--test-without-sample-check', '--deploy', '--config', config];
  const gitBash = await run(args, { cwd: dir, node: as('win32'), env: { MSYSTEM: 'MINGW64' } });
  assert.equal(gitBash.code, 1, gitBash.out);
  assert.ok(gitBash.out.includes('run it as `DEPLOY_OUTSIDE_MAIN=1 npm run deploy` (in Git Bash)'), gitBash.out);
  assert.doesNotMatch(gitBash.out, /cmd \/c/);
  const prompt = await run(args, { cwd: dir, node: as('win32') });
  assert.ok(prompt.out.includes('`cmd /c "set DEPLOY_OUTSIDE_MAIN=1&& npm run deploy"` (in Command Prompt or PowerShell)'), prompt.out);
});

test('a file in content/pages that the site won\'t show as a page is named, with the name to give it', async () => {
  const pages = join(copy, 'content/pages');
  const odd = ['our-story.md.txt', 'things.MD', 'x.markdown', 'no-ending'];
  for (const f of odd) writeFileSync(join(pages, f), '---\ntitle: A page\n---\n\nWords.\n');
  writeFileSync(join(pages, '.DS_Store'), '');
  mkdirSync(join(pages, 'drafts'));
  try {
    const r = await inCopy([]);
    for (const [f, to] of [['our-story.md.txt', 'our-story.md'], ['things.MD', 'things.md'], ['x.markdown', 'x.md'], ['no-ending', 'no-ending.md']]) {
      assert.ok(r.out.includes(`Warning: content/pages/${f} doesn't appear on the site, because only files whose names end in .md, in lowercase, are pages. If it's a page, rename it to ${to}.`), `${f}: ${r.out}`);
    }
    assert.match(r.out, /Warning: content\/pages\/drafts is a folder, and the site shows only the pages right inside content\/pages/);
    assert.doesNotMatch(r.out, /\.DS_Store/);
  } finally {
    for (const f of [...odd, '.DS_Store']) rmSync(join(pages, f), { force: true });
    rmSync(join(pages, 'drafts'), { recursive: true, force: true });
  }
});

test('only a deploy from a computer is told it may remove a database id that isn\'t one', async () => {
  const config = join(files, 'bad-id.jsonc');
  writeFileSync(config, '{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "<your database id>" }], "vars": { "DEMO_MODE": "false" } }');
  const local = await run([script, '--test-without-sample-check', '--deploy', '--config', config]);
  assert.match(local.out, /isn’t a real database id\. Paste the id Cloudflare showed when you made the database, or remove the line to let Wrangler make one\./);
  const cloudflare = await run([script, '--test-without-sample-check', '--config', config], { env: { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: 'garden-party' } });
  assert.match(cloudflare.out, /isn’t a real database id\. Paste the id Cloudflare showed when you made the database, which the D1 page of the Cloudflare dashboard shows too\./);
  assert.doesNotMatch(cloudflare.out, /remove the line/);
});

test('Node 23 before 23.6, which can\'t read the site\'s .ts files, is told which version to install', async () => {
  const version = (v) => ['--import', `data:text/javascript,Object.defineProperty(process,"versions",{value:{...process.versions,node:"${v}"}})`];
  const config = join(files, 'node.jsonc');
  writeFileSync(config, '{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "0123abcd-4567-89ab-cdef-0123456789ab" }], "vars": { "DEMO_MODE": "false" } }');
  const args = [script, '--test-without-sample-check', '--config', config];
  for (const v of ['23.0.0', '23.5.0']) {
    const r = await run(args, { node: version(v) });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, new RegExp(`This site needs Node\\.js 22\\.23\\.4 or newer \\(in version 23, 23\\.6 or newer\\), and this terminal has Node\\.js ${v.replace(/\./g, '\\.')}`));
  }
  for (const v of ['23.6.0', '24.0.0']) assert.doesNotMatch((await run(args, { node: version(v) })).out, /This site needs Node\.js/, v);
});

test('on Cloudflare, a safety check that couldn\'t run is said last and framed so it stands out in the build log', async () => {
  // Cloudflare's copy of a live branch that can't reach GitHub's main, nor has a main of its own.
  const dir = join(home, 'live-only');
  execFileSync('git', ['init', '-q', '-b', 'live', dir]);
  execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'merge main']);
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', join(home, 'gone.git')]);
  const config = join(files, 'live.jsonc');
  writeFileSync(config, '{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "0123abcd-4567-89ab-cdef-0123456789ab" }], "vars": { "DEMO_MODE": "false" } }');
  const child = spawn(process.execPath, [script, '--test-without-sample-check', '--config', config], { cwd: dir, env: { ...cleanEnv(), WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: 'garden-party', REPO_PRIVATE_CONFIRMED: '1' } });
  // Warnings go to the error stream, which reaches the build log in the order written. The other stream may
  // arrive here before or after it, so only this one is read.
  let warned = '';
  child.stderr.on('data', (d) => (warned += d));
  child.stdout.resume();
  const code = await new Promise((done) => child.on('close', done));
  assert.equal(code, 0, warned);
  const lines = warned.trimEnd().split(/\r?\n/);
  assert.match(lines.at(-1), /^!{72}$/);
  assert.match(lines.at(-2), /^!! Warning: GitHub's main couldn't be read from Cloudflare's copy of the repository, so nothing checked that the live branch holds only what main holds\. The build goes on\./);
  assert.match(lines.at(-3), /^!! READ THIS: one of the site's safety checks couldn't run on this build\.$/);
  assert.match(lines.at(-4), /^!{72}$/);
});

test('a copy whose git address isn\'t on github.com is told that trying again won\'t help, and how to go on', async () => {
  const dir = join(home, 'elsewhere');
  execFileSync('git', ['init', '-q', '-b', 'live', dir]);
  execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-q', '--allow-empty', '-m', 'merge main']);
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', join(home, 'kept-elsewhere.git')]);
  const config = join(files, 'elsewhere.jsonc');
  writeFileSync(config, '{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "0123abcd-4567-89ab-cdef-0123456789ab" }], "vars": { "DEMO_MODE": "false" } }');
  const r = await run([script, '--test-without-sample-check', '--config', config], { cwd: dir, env: { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: 'garden-party' } });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /this copy's git remote isn't on github\.com, so GitHub couldn't be asked whether it's private\. Trying again won't change that\. If your copy is kept somewhere other than GitHub on purpose, check there that only the people you choose can see it, then set the variable REPO_PRIVATE_CONFIRMED to 1: in the Cloudflare dashboard/);
  assert.doesNotMatch(r.out, /keeps stopping, open the repository on GitHub/);
});

test('a KEEP_SAMPLE_WORDS that holds no word, like an empty value or a pair of quote marks, isn\'t named as turning a check off', async () => {
  const config = join(files, 'keep-nothing.jsonc');
  writeFileSync(config, '{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "0123abcd-4567-89ab-cdef-0123456789ab" }], "vars": { "DEMO_MODE": "false" } }');
  const cloudflare = { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: 'garden-party' };
  for (const keep of ['', '  ', '""', '“”', ' , ']) {
    const r = await run([script, '--test-without-sample-check', '--config', config], { env: { ...cloudflare, KEEP_SAMPLE_WORDS: keep } });
    assert.doesNotMatch(r.out, /KEEP_SAMPLE_WORDS \(/, JSON.stringify(keep));
  }
  const kept = await run([script, '--test-without-sample-check', '--config', config], { env: { ...cloudflare, KEEP_SAMPLE_WORDS: '"Ashgrove"' } });
  assert.match(kept.out, /KEEP_SAMPLE_WORDS \(the check for the sample's made-up names and places\)/);
});

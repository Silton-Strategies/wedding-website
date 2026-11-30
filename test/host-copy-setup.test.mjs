// What a host meets when setting up on their own computer, the way START-HERE step 8B has it: a terminal
// with no Git, Windows, GitHub Desktop, no connection to GitHub, a typing mistake in event.config.ts, and
// the checks run some other way than `npm run build`. Each test fails if a host would be stuck, misled or
// left with a safety check switched off.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, symlinkSync, linkSync, copyFileSync, utimesSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubStub } from './support/github-stub.mjs';
import { copySite, cleanEnv, liveNames } from './support/site-copy.mjs';
import { findSampleLeftovers, describeLeftovers, configText, SAMPLE_PHRASES } from '../scripts/sample-check.mjs';
import { buildChecks } from '../scripts/site-name.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const REPO = 'example-family/garden-party';
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
let home;
let dir;
let configFile;
let github;
const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { stdio: 'ignore' });

before(async () => {
  home = mkdtempSync(join(tmpdir(), 'host-setup-'));
  // A private copy on GitHub and a folder cloned from it, on main with everything pushed.
  const remote = join(home, 'github.com', `${REPO}.git`);
  mkdirSync(remote, { recursive: true });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', remote]);
  dir = join(home, 'site');
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  git('remote', 'add', 'origin', remote);
  git('commit', '-q', '--allow-empty', '-m', 'start');
  git('push', '-q', 'origin', 'main');
  configFile = join(home, 'wrangler.jsonc');
  writeFileSync(configFile, `{ "name": "garden-party", "d1_databases": [{ "binding": "DB", "database_name": "garden-party", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
  github = await githubStub();
});
after(() => {
  github.close();
  rmSync(home, { recursive: true, force: true });
});

const windows = process.platform === 'win32';

/** Runs a command. A run of the deploy check leaves out the sample check unless `sampleCheck` is set. */
function run(cmd, args, { cwd = dir, env = {}, sampleCheck = false } = {}) {
  const base = cleanEnv(github.env);
  // The engine's own sample pages hold the sample's words on purpose.
  const at = args.findIndex((a) => a.endsWith('check-config.mjs'));
  if (at !== -1 && !sampleCheck) args = [...args.slice(0, at + 1), '--test-without-sample-check', ...args.slice(at + 1)];
  // Windows spells it Path, and a child given both Path and PATH may search either, so a test's own PATH
  // replaces whichever spelling the terminal had.
  if ('PATH' in env) for (const k of Object.keys(base)) if (k.toUpperCase() === 'PATH') delete base[k];
  const child = spawn(cmd, args, { cwd, env: { ...base, ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}
const deploy = (opts = {}) => run(process.execPath, [...(opts.node ?? []), script, '--deploy', '--config', configFile], opts);

/**
 * A folder holding only Node, like a terminal where Git isn't installed. Windows lets only an administrator
 * or Developer Mode make a file symlink, so there Node is linked in as node.exe, or copied when the folder is
 * on another drive.
 */
function onlyNode(name) {
  const bin = join(home, name);
  mkdirSync(bin, { recursive: true });
  if (!windows) symlinkSync(process.execPath, join(bin, 'node'));
  else {
    try {
      linkSync(process.execPath, join(bin, 'node.exe'));
    } catch {
      copyFileSync(process.execPath, join(bin, 'node.exe'));
    }
  }
  return bin;
}

test('a terminal with no Git is told to install Git, not that the folder is a Download ZIP copy', async () => {
  // Like a Windows or Mac terminal where only GitHub Desktop's own Git exists.
  const bin = onlyNode('only-node');
  const r = await deploy({ env: { PATH: bin, REPO_PRIVATE_CONFIRMED: '1' } });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Git isn't installed for the terminal/);
  assert.match(r.out, /git-scm\.com/);
  assert.doesNotMatch(r.out, /Download ZIP|no git remote named origin/);
  // It is said once, and passing the main check on purpose still can't ask GitHub whether the copy is private.
  assert.equal(r.out.match(/Git isn't installed/g).length, 1);
  const waived = await deploy({ env: { PATH: bin, REPO_PRIVATE_CONFIRMED: '1', DEPLOY_OUTSIDE_MAIN: '1' } });
  assert.equal(waived.code, 1, waived.out);
  assert.match(waived.out, /Install Git from git-scm\.com/);
});

// Apple's stand-in exists only on a Mac, and Windows runs a git only as a program, never as a script like this one.
test('a Mac whose git is only Apple\'s stand-in is told how to install the tools, not that the folder is a ZIP copy', { skip: windows && 'a Mac\'s stand-in git can\'t be made on Windows' }, async () => {
  // A git that runs but fails, as on a Mac before the developer tools are installed.
  const bin = onlyNode('placeholder-git');
  writeFileSync(join(bin, 'git'), '#!/bin/sh\necho "xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools), missing xcrun" >&2\nexit 1\n', { mode: 0o755 });
  const r = await deploy({ env: { PATH: bin, REPO_PRIVATE_CONFIRMED: '1' } });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Git is installed but can't run/);
  assert.match(r.out, /Git said: "xcrun: error: invalid active developer path/);
  assert.match(r.out, /xcode-select --install/);
  assert.doesNotMatch(r.out, /Download ZIP|no git remote named origin/);
});

test('a .dev.vars saved as rich text, or under another name, is pointed out before npm run dev can\'t sign anyone in', async () => {
  const copy = copySite(join(mkdtempSync(join(tmpdir(), 'host-setup-devvars-')), 'site'));
  const plain = () => run(process.execPath, [join(copy, 'scripts/check-config.mjs')], { cwd: copy });
  try {
    writeFileSync(join(copy, '.dev.vars'), '{\\rtf1\\ansi GUEST_PASSWORD="made-up"}');
    const rtf = await plain();
    assert.equal(rtf.code, 0, rtf.out);
    assert.match(rtf.out, /Warning: \.dev\.vars is saved as rich text/);
    assert.match(rtf.out, /cp \.dev\.vars\.example \.dev\.vars/);
    rmSync(join(copy, '.dev.vars'));
    writeFileSync(join(copy, '.dev.vars.txt'), 'GUEST_PASSWORD="made-up"\n');
    assert.match((await plain()).out, /Warning: There is a file named \.dev\.vars\.txt/);
  } finally {
    rmSync(join(copy, '..'), { recursive: true, force: true });
  }
});

test('on Windows the way past is one command that pastes whole and leaves nothing set afterwards', async () => {
  git('switch', '-q', '-c', 'draft');
  try {
    // Each run says which system it is on, so the test reads the same on any computer. Windows always sets
    // TEMP, which Node's temporary folder comes from there, so a Mac or Linux terminal pretending to be
    // Windows gets it too.
    const as = (platform) => ['--import', `data:text/javascript,Object.defineProperty(process,"platform",{value:"${platform}"})`];
    const r = await deploy({ node: as('win32'), env: { TEMP: tmpdir(), TMP: tmpdir() } });
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes('`cmd /c "set DEPLOY_OUTSIDE_MAIN=1&& npm run deploy"` (in Command Prompt or PowerShell)'), r.out);
    assert.doesNotMatch(r.out, /\$env:|Remove-Item/);
    const mac = await deploy({ node: as('darwin') });
    assert.ok(mac.out.includes('`DEPLOY_OUTSIDE_MAIN=1 npm run deploy`'), mac.out);
  } finally {
    git('switch', '-q', 'main');
  }
});

test('DEPLOY_OUTSIDE_MAIN still names every check it passed', async () => {
  git('switch', '-q', '-c', 'draft-two');
  writeFileSync(join(dir, 'half-done.md'), 'a draft');
  try {
    const r = await deploy({ env: { DEPLOY_OUTSIDE_MAIN: '1' } });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Warning: This folder is on the branch "draft-two", not main\. Going on because DEPLOY_OUTSIDE_MAIN is 1/);
    assert.match(r.out, /Warning: 1 file has changes that aren't committed\. Going on because DEPLOY_OUTSIDE_MAIN is 1/);
  } finally {
    rmSync(join(dir, 'half-done.md'));
    git('switch', '-q', 'main');
  }
});

// Git starts each line with a two-letter status whose first letter is often a space, as for the database id
// Wrangler writes into wrangler.jsonc after the first deploy.
test('the files with uncommitted changes are named in full', async () => {
  writeFileSync(join(dir, 'wrangler.jsonc'), '{}\n');
  writeFileSync(join(dir, 'old name.md'), 'a page');
  git('add', '-A');
  git('commit', '-q', '-m', 'files to change');
  writeFileSync(join(dir, 'wrangler.jsonc'), '{ "database_id": "new" }\n');
  git('mv', 'old name.md', 'new name.md');
  try {
    const r = await deploy();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /These files have changes that aren't committed yet: (wrangler\.jsonc, new name\.md|new name\.md, wrangler\.jsonc)\./);
  } finally {
    git('reset', '-q', '--hard', 'HEAD~1');
  }
});

test('when GitHub can\'t be reached to compare main, the deploy stops, unless GitHub Desktop fetched just now', async () => {
  const remote = join(home, 'github.com', `${REPO}.git`);
  // An address that no longer answers, as when the computer is offline from GitHub.
  git('remote', 'set-url', 'origin', join(home, 'github.com', 'example-family', 'garden-party-gone.git'));
  try {
    const fetchHead = join(dir, '.git', 'FETCH_HEAD');
    writeFileSync(fetchHead, '');
    // File times come from the computer's own clock, which the deploy check reads, even when the tests
    // run with their clock moved (support/register.mjs).
    const clock = statSync(fetchHead).mtimeMs;
    const old = new Date(clock - 60 * 60 * 1000);
    utimesSync(fetchHead, old, old);
    const r = await deploy();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /GitHub couldn't be reached/);
    assert.match(r.out, /Fetch origin in GitHub Desktop, or run git pull/);
    // Windows is told the same command in the form its terminals take.
    assert.match(r.out, /DEPLOY_OUTSIDE_MAIN=1(?:&&)? npm run deploy/);
    // Someone offline on purpose can still pass it, and is told what wasn't compared.
    const waived = await deploy({ env: { DEPLOY_OUTSIDE_MAIN: '1' } });
    assert.equal(waived.code, 0, waived.out);
    assert.match(waived.out, /Warning: GitHub couldn't be reached, so this folder wasn't compared with GitHub's main\. Going on because DEPLOY_OUTSIDE_MAIN is 1/);

    // GitHub Desktop, signed in where the terminal isn't, fetched a minute ago into this same folder, from the
    // same address. The terminal's Git is then kept from reaching it, as when it isn't signed in.
    git('remote', 'set-url', 'origin', remote);
    const offline = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'protocol.file.allow', GIT_CONFIG_VALUE_0: 'never' };
    git('fetch', '-q', 'origin');
    // Timed from the fetch just made, since the deploys above may have taken a while on a slow machine. The
    // check counts whole minutes from when it starts, which on a slow machine may be a minute or more later,
    // so any count inside its ten minutes passes, worded to match its number.
    const fetchedAt = () => new Date(statSync(fetchHead).mtimeMs - 40 * 1000);
    let now = fetchedAt();
    utimesSync(fetchHead, now, now);
    const fresh = await deploy({ env: offline });
    assert.equal(fresh.code, 0, fresh.out);
    assert.match(fresh.out, /compared with GitHub's main as it was fetched (?:1 minute|[2-9] minutes) ago/);
    // What it fetched still stops a folder that is behind it.
    git('commit', '-q', '--allow-empty', '-m', 'merged on GitHub');
    git('push', '-q', 'origin', 'main');
    git('reset', '-q', '--hard', 'HEAD~1');
    git('fetch', '-q', 'origin');
    now = fetchedAt();
    utimesSync(fetchHead, now, now);
    const behind = await deploy({ env: offline });
    assert.equal(behind.code, 1, behind.out);
    assert.match(behind.out, /GitHub's main has 1 change that this folder doesn't have yet/);
    assert.match(behind.out, /Pull origin in GitHub Desktop/);
  } finally {
    git('remote', 'set-url', 'origin', remote);
    git('fetch', '-q', 'origin', 'main');
    git('reset', '-q', '--hard', 'FETCH_HEAD');
  }
});

test('a non-GitHub address confirmed by hand says plainly that nothing checked the copy is private', async () => {
  const other = mkdtempSync(join(tmpdir(), 'host-setup-mirror-'));
  try {
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', other]);
    git('remote', 'set-url', 'origin', other);
    git('push', '-q', 'origin', 'main');
    const r = await deploy({ env: { REPO_PRIVATE_CONFIRMED: '1' } });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /isn't on github\.com/);
    assert.match(r.out, /GitHub wasn't asked at all, so nothing checked that the repository is private/);
    assert.doesNotMatch(r.out, /A public answer would still stop/);
  } finally {
    git('remote', 'set-url', 'origin', join(home, 'github.com', `${REPO}.git`));
    rmSync(other, { recursive: true, force: true });
  }
});

test('an apostrophe that breaks event.config.ts gets a plain explanation with the line', async () => {
  const copy = copySite(join(mkdtempSync(join(tmpdir(), 'host-setup-copy-')), 'site'));
  try {
    const file = join(copy, 'event.config.ts');
    // A line added right after the opening one, so this works on any host's config, whatever its layout.
    const lines = readFileSync(file, 'utf8').split('\n');
    const at = lines.findIndex((l) => /export default/.test(l)) + 1;
    lines.splice(at, 0, "  hosts: 'Priya and Tom's family',");
    writeFileSync(file, lines.join('\n'));
    const r = await run(process.execPath, [join(copy, 'scripts/check-config.mjs')], { cwd: copy });
    assert.equal(r.code, 1, r.out);
    // The line shown is the one whose number is given, so a host who looks for it finds the mistake.
    assert.ok(r.out.includes(`because of a typing mistake on line ${at + 1}:\n      hosts: 'Priya and Tom's family',\n`), r.out);
    assert.match(r.out, /curly apostrophe \(’\)/);
    assert.doesNotMatch(r.out, /at parseTypeScript|node:internal/);
  } finally {
    rmSync(join(copy, '..'), { recursive: true, force: true });
  }
});

test('a plain check of the untouched sample passes, but says the site isn\'t ready to publish', async () => {
  // On the staging branch this copy's names end in -staging, which stops the check wherever it can't tell
  // the branch, and the tests leave out the variables that tell it. The live names stand in there.
  const own = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  const live = join(home, 'live-wrangler.jsonc');
  if (liveNames(own) !== own) writeFileSync(live, liveNames(own));
  const r = await run(process.execPath, [script, ...(liveNames(own) === own ? [] : ['--config', live])], { cwd: fileURLToPath(new URL('..', import.meta.url)), sampleCheck: true });
  assert.equal(r.code, 0, r.out);
  const sample = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').includes('"my-event-site"');
  // A host's own copy has its own name and words, so only the kit's sample gets the note.
  if (sample) {
    assert.match(r.out, /Not ready to publish yet/);
    assert.match(r.out, /the name my-event-site in wrangler\.jsonc/);
    assert.match(r.out, /"sample: true" line/);
  }
  const named = await run(process.execPath, [script, '--config', configFile], { cwd: fileURLToPath(new URL('..', import.meta.url)) });
  assert.doesNotMatch(named.out, /Not ready to publish yet/);
});

test('wording a real wedding may use stops a deploy only next to the sample\'s made-up names', () => {
  const mine = { 'content/pages/faq.md': 'Garden formal. Dinner is in the mill barn, with a biscuit bar.' };
  assert.deepEqual(findSampleLeftovers(mine), []);
  // The sample's names count only next to another of its words, since a real couple may share them.
  assert.deepEqual(findSampleLeftovers({ ...mine, 'event.config.ts': configText({ hosts: 'Jamie and Morgan' }) }), []);
  const sample = { ...mine, 'event.config.ts': configText({ hosts: 'Jamie and Morgan', placeLine: 'Quillmere' }) };
  const found = findSampleLeftovers(sample).map((f) => f.word);
  assert.ok(found.includes('Jamie and Morgan'));
  for (const p of SAMPLE_PHRASES.filter((w) => mine['content/pages/faq.md'].toLowerCase().includes(w.toLowerCase()))) assert.ok(found.includes(p), p);
  // The help's example is a word this site really holds, never the other kit's hotel.
  const told = describeLeftovers(findSampleLeftovers({ 'event.config.ts': configText({ place: 'Quillmere Creek Cottages' }) }));
  assert.match(told, /KEEP_SAMPLE_WORDS="Quillmere"/);
  assert.doesNotMatch(told, /Quillmere Wharf Hotel/);
});

test('only phone numbers set aside for examples pass the privacy check', () => {
  const repo = mkdtempSync(join(tmpdir(), 'host-setup-phone-'));
  const check = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));
  const privateCheck = (line) => {
    writeFileSync(join(repo, 'notes.md'), `${line}\n`);
    execFileSync('git', ['-C', repo, 'add', '-A']);
    try {
      execFileSync(process.execPath, [check], { cwd: repo, stdio: 'pipe' });
      return 0;
    } catch (err) {
      return err.status;
    }
  };
  try {
    execFileSync('git', ['init', '-q', repo]);
    // Built from parts, so this file holds no real-looking number for the check to find. No phone has the 299
    // area code, so none of them can ring anyone.
    for (const real of [`299-555-${'12'}34`, `+1 299 555 ${'98'}76`, `(299) 555-${'02'}00`, `(299)555-${'12'}34`, `299555${'12'}34`]) assert.equal(privateCheck(`Call ${real}`), 1, real);
    for (const example of ['612-555-0123', '+1 555-0100', '(555) 010-0199', '555-0142', '(612)555-0101', '6125550199']) assert.equal(privateCheck(`Call ${example}`), 0, example);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('a build started some other way than npm run build still runs the privacy check on what it built', async () => {
  const copy = copySite(join(mkdtempSync(join(tmpdir(), 'host-setup-build-')), 'site'));
  const was = process.env.npm_lifecycle_event;
  try {
    // A host's copy may have no content folder at all.
    mkdirSync(join(copy, 'content'), { recursive: true });
    writeFileSync(join(copy, 'content/guests.csv'), 'name\nA\n');
    const hooks = buildChecks(copy).hooks;
    process.env.npm_lifecycle_event = 'npx';
    assert.throws(() => hooks['astro:build:done'](), /guests\.csv looks like a spreadsheet/);
    // The config and color checks run before Astro builds anything.
    hooks['astro:build:start']();
    writeFileSync(join(copy, 'event.config.ts'), 'export default { theme: \'no-such-theme\' };\n');
    assert.throws(() => hooks['astro:build:start'](), /check|theme|event/i);
    // `npm run build` runs the same checks itself, before and after Astro.
    process.env.npm_lifecycle_event = 'build';
    hooks['astro:build:start']();
    hooks['astro:build:done']();
  } finally {
    if (was === undefined) delete process.env.npm_lifecycle_event;
    else process.env.npm_lifecycle_event = was;
    rmSync(join(copy, '..'), { recursive: true, force: true });
  }
});

test('Astro sends no usage counts, and npm run check:dev stops only the test server it started', async () => {
  await import('../astro.config.mjs');
  assert.equal(process.env.ASTRO_TELEMETRY_DISABLED, '1');
  const dev = readFileSync(new URL('../scripts/check-dev.mjs', import.meta.url), 'utf8');
  // npx can't be started without a shell on Windows, and `astro dev stop` stops the hosts' own server too.
  assert.doesNotMatch(dev, /spawn(Sync)?\('npx'/);
  assert.doesNotMatch(dev, /'dev', 'stop'/);
  assert.match(dev, /--ignore-lock/);
  assert.match(dev, /process\.execPath/);
});

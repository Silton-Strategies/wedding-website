// Guards for the setup checks a host meets on their own computer and in Cloudflare's build: Windows paths,
// the privacy check's phone, email and photo rules, the staging Worker's names, a build made on another
// commit, a computer that signs Git in by itself, and what `npm run check` says last. Each one fails if the
// problem comes back.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { githubStub } from './support/github-stub.mjs';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { withDeployGate, buildSource, DEPLOY_GATE } from '../scripts/site-name.mjs';
import { findSampleLeftovers } from '../scripts/sample-check.mjs';
import { KIT_ONLY } from './support/sample-shape.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const script = join(root, 'scripts/check-config.mjs');
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
const REPO = 'example-family/lakeside-party';
let dir;
let configs;
let github;
const git = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'setup-checks-'));
  configs = mkdtempSync(join(tmpdir(), 'setup-checks-files-'));
  const remote = join(configs, 'github.com', `${REPO}.git`);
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

function run(cmd, args, { cwd = dir, env = {} } = {}) {
  const child = spawn(cmd, args, { cwd, env: { ...cleanEnv(github.env), ...env } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}
const wrangler = ({ name = 'lakeside-party', db = name } = {}) => {
  const file = join(configs, `w-${Math.random().toString(36).slice(2)}.jsonc`);
  writeFileSync(file, `{ "name": "${name}", "d1_databases": [{ "binding": "DB", "database_name": "${db}", "database_id": "${ID}" }], "vars": { "DEMO_MODE": "false" } }`);
  return file;
};
// The engine's own sample pages hold the sample's words on purpose, so the sample check is left out.
const check = (args, opts) => run(process.execPath, [script, '--test-without-sample-check', ...args], opts);
const ci = (more = {}) => ({ WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: 'lakeside-party', ...more });

// On Windows a joined path starts with a drive letter, which Node's import() reads as a web
// address and refuses, so every dynamic import of a file on disk goes through pathToFileURL.
test('no script or test hands import() a plain file path', () => {
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(mjs|js|ts)$/.test(f)) files.push(p);
    }
  };
  for (const d of ['scripts', 'test', 'src']) walk(join(root, d));
  files.push(join(root, 'astro.config.mjs'));
  const bad = [];
  for (const f of files) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/\bimport\(\s*([^)]*)/g)) {
        // A joined or resolved path, a template that starts with a folder held in a variable, or a variable.
        if (/^(path\.)?(join|resolve|dirname|fileURLToPath)\(|^`\$\{|^[A-Za-z_$][\w$.]*\s*$/.test(m[1])) bad.push(`${f.slice(root.length)}:${i + 1}: ${line.trim()}`);
      }
    });
  }
  assert.deepEqual(bad, [], 'use import(pathToFileURL(path).href)');
});

test('a site in a folder whose name has # or % in it still reads event.config.ts', async () => {
  const home = mkdtempSync(join(tmpdir(), 'setup-checks-path-'));
  try {
    // A plain path is read as an address too, where # starts a fragment, so this fails the way Windows did.
    const copy = copySite(join(home, 'Our party #1 %41'));
    const r = await run(process.execPath, [join(copy, 'scripts/check-config.mjs')], { cwd: copy });
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /couldn't be read/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('GitHub\'s check also builds and checks the kit on Windows', { skip: KIT_ONLY }, () => {
  const yml = readFileSync(join(root, '.github/workflows/check.yml'), 'utf8');
  const windows = yml.slice(yml.indexOf('runs-on: windows-latest'));
  assert.ok(yml.includes('runs-on: windows-latest'));
  for (const step of ['run: npm ci', 'run: npm run build', 'run: node scripts/check-config.mjs']) assert.ok(windows.includes(step), step);
});

// The note that the site isn't ready to publish comes again after thousands of lines of tests.
test('npm run check ends by saying again whether the site is ready to publish', async () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.match(pkg.scripts.check, /&& npm test && node scripts\/check-config\.mjs --summary$/);
  const sample = join(configs, 'sample.jsonc');
  writeFileSync(sample, '{ "name": "my-event-site", "d1_databases": [{ "binding": "DB", "database_name": "my-event-site" }], "vars": { "DEMO_MODE": "false" } }');
  // With the sample check on, as `npm run check` runs it.
  const r = await run(process.execPath, [script, '--summary', '--config', sample], { cwd: root });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /^Not ready to publish yet/);
  assert.doesNotMatch(r.out, /look right/);
  // A ready site's summary adds nothing.
  assert.equal((await check(['--summary', '--config', wrangler()], { cwd: root })).out.trim(), '');
});

// Thousands of lines of test results end in figures a host can't easily read, so the last line says plainly that
// everything passed, and only `npm run check` says it, since only there did every check and test run first.
test('npm run check ends with one plain line saying every check passed', async () => {
  const ready = await check(['--summary', '--config', wrangler()], { cwd: root, env: { npm_lifecycle_event: 'check' } });
  assert.equal(ready.code, 0, ready.out);
  assert.equal(ready.out.trim(), 'All checks passed. Ready to publish.');
  const sample = join(configs, 'sample-check.jsonc');
  writeFileSync(sample, '{ "name": "my-event-site", "d1_databases": [{ "binding": "DB", "database_name": "my-event-site" }], "vars": { "DEMO_MODE": "false" } }');
  const notYet = await run(process.execPath, [script, '--summary', '--config', sample], { cwd: root, env: { npm_lifecycle_event: 'check' } });
  assert.equal(notYet.code, 0, notYet.out);
  assert.match(notYet.out, /^All checks passed\.\r?\nNot ready to publish yet\./);
  assert.doesNotMatch(notYet.out, /Ready to publish\./);
});

// A site name with the word demo and a malformed database id pass a plain check and stop only a deploy, so the
// summary on a pull request into live names them before the merge, not after it.
test('the not-ready summary names the stops only a deploy makes, a demo name and a database id that isn\'t one', async () => {
  const demoName = await check(['--summary', '--config', wrangler({ name: 'spring-demo-party' })], { cwd: root });
  assert.equal(demoName.code, 0, demoName.out);
  assert.match(demoName.out, /^Not ready to publish yet\..*the word demo in the name spring-demo-party/s);
  const badId = join(configs, 'bad-id.jsonc');
  writeFileSync(badId, '{ "name": "lakeside-party", "d1_databases": [{ "binding": "DB", "database_name": "lakeside-party", "database_id": "paste-it-here" }], "vars": { "DEMO_MODE": "false" } }');
  const id = await check(['--summary', '--config', badId], { cwd: root });
  assert.equal(id.code, 0, id.out);
  assert.match(id.out, /^Not ready to publish yet\..*a "database_id" in bad-id\.jsonc that isn't a real database id/s);
  // The deploy check stops on both, as the summary says it would.
  assert.equal((await check(['--deploy', '--config', badId], { cwd: root, env: { REPO_PRIVATE_CONFIRMED: '1', DEPLOY_OUTSIDE_MAIN: '1' } })).code, 1);
});

// The privacy check, run in a throwaway Git copy.
function privateCheck(files) {
  const repo = mkdtempSync(join(tmpdir(), 'setup-checks-private-'));
  try {
    for (const [f, data] of Object.entries(files)) {
      mkdirSync(dirname(join(repo, f)), { recursive: true });
      writeFileSync(join(repo, f), data);
    }
    execFileSync('git', ['init', '-q', repo]);
    execFileSync('git', ['-C', repo, 'add', '-f', '.']);
    const r = spawnSync(process.execPath, [join(root, 'scripts/check-private.mjs')], { cwd: repo, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

test('a phone number written without spaces, or as ten digits, is caught, and ids and times are not', () => {
  // Built from parts, so this file holds no real-looking number for the check to find. No phone has the 299
  // area code, so none of them can ring anyone.
  for (const real of [`(299)734-${'22'}91`, `299734${'22'}91`, `299.734.${'22'}91`]) assert.equal(privateCheck({ 'notes.md': `Call ${real}\n` }).code, 1, real);
  for (const fine of ['Sent at 1764400000', 'Order 17644000001', '(612)555-0123', '6125550123', 'Version 2027-05-14']) assert.equal(privateCheck({ 'notes.md': `${fine}\n` }).code, 0, fine);
});

test('only a noreply or no-reply mailbox passes the email rule, not any address with noreply in it', () => {
  const at = '@';
  assert.equal(privateCheck({ 'notes.md': `From noreply${at}service.invalid or no-reply${at}service.invalid\n` }).code, 0);
  for (const real of [`jo.noreply${at}mail.invalid`, `noreplyjo${at}mail.invalid`, `12345+jo${at}users.noreply.github.invalid`]) {
    assert.equal(privateCheck({ 'notes.md': `Write to ${real}\n` }).code, 1, real);
  }
});

// Small made-up images, with only the parts the check reads.
const seg = (marker, body) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff]), body]);
const jpeg = (...segments) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments, Buffer.from([0xff, 0xda, 0x00, 0x02, 1, 2, 3, 0xff, 0xd9])]);
const jfif = seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'));
const icc = seg(0xe2, Buffer.from('ICC_PROFILE\0\x01\x01color', 'latin1'));
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]); };
const png = (...chunks) => Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', Buffer.alloc(13)), ...chunks, chunk('IDAT', Buffer.alloc(4)), chunk('IEND', Buffer.alloc(0))]);
const riff = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32LE(data.length); return Buffer.concat([Buffer.from(type, 'latin1'), len, data, Buffer.alloc(data.length % 2)]); };
const webp = (...chunks) => { const body = Buffer.concat([Buffer.from('WEBP'), riff('VP8X', Buffer.alloc(10)), ...chunks]); const len = Buffer.alloc(4); len.writeUInt32LE(body.length); return Buffer.concat([Buffer.from('RIFF'), len, body]); };

test('a photo that carries GPS, camera or other hidden details stops the build, and says how to strip it', () => {
  const tainted = {
    'gps.jpg': jpeg(jfif, seg(0xe1, Buffer.from('Exif\0\0II*\0\x08\0\0\0', 'latin1'))),
    'xmp.JPG': jpeg(jfif, seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>', 'latin1'))),
    'iptc.jpeg': jpeg(seg(0xed, Buffer.from('Photoshop 3.0\0', 'latin1'))),
    'exif.png': png(chunk('eXIf', Buffer.from('II*\0', 'latin1'))),
    'notes.png': png(chunk('tEXt', Buffer.from('Comment\0taken at home', 'latin1'))),
    'exif.webp': webp(riff('EXIF', Buffer.from('II*\0', 'latin1'))),
    'xmp.webp': webp(riff('XMP ', Buffer.from('<x:xmpmeta/>', 'latin1'))),
  };
  for (const [name, bytes] of Object.entries(tainted)) {
    const r = privateCheck({ [`content/photos/${name}`]: bytes });
    assert.equal(r.code, 1, name);
    assert.ok(r.out.includes(`content/photos/${name} holds hidden details`), r.out);
    assert.match(r.out, /squoosh\.app/);
  }
  // A color profile is part of the picture, so a photo with only that passes, as does the kit's own placeholder.
  const clean = { 'content/photos/clean.jpg': jpeg(jfif, icc), 'content/photos/clean.png': png(), 'content/photos/clean.webp': webp(riff('VP8L', Buffer.alloc(6))) };
  const photos = join(root, 'content/photos');
  for (const f of existsSync(photos) ? readdirSync(photos).filter((x) => !/README/i.test(x)) : []) clean[`content/photos/${f}`] = readFileSync(join(root, 'content/photos', f));
  const r = privateCheck(clean);
  assert.equal(r.code, 0, r.out);
});

// The staging branch's names must never reach main or live.
test('a staging Worker\'s names stop a deploy on any branch but staging', async () => {
  const staged = wrangler({ name: 'lakeside-party-staging' });
  const live = await check(['--config', staged], { env: ci({ WRANGLER_CI_OVERRIDE_NAME: 'lakeside-party-staging' }) });
  assert.equal(live.code, 1, live.out);
  assert.match(live.out, /"name" \(lakeside-party-staging\) and "database_name" \(lakeside-party-staging\) end in -staging/);
  assert.match(live.out, /this deploy is for the branch "live"/);
  assert.match(live.out, /"database_id"/);
  // A deploy from a computer on main stops too.
  const local = await check(['--deploy', '--config', staged]);
  assert.equal(local.code, 1, local.out);
  assert.match(local.out, /end in -staging/);
  // Only the database's name left over from staging still stops.
  assert.match((await check(['--config', wrangler({ db: 'lakeside-party-staging' })], { env: ci() })).out, /"database_name" \(lakeside-party-staging\) ends in -staging/);
  // The staging branch itself still publishes its own Worker.
  const ok = await check(['--config', staged], { env: ci({ WORKERS_CI_BRANCH: 'staging', WRANGLER_CI_OVERRIDE_NAME: 'lakeside-party-staging' }) });
  assert.equal(ok.code, 0, ok.out);
});

test('when Cloudflare builds another Worker name, the fix also names the database_id', async () => {
  const r = await check(['--config', wrangler()], { env: ci({ WRANGLER_CI_OVERRIDE_NAME: 'lakeside' }) });
  assert.equal(r.code, 1);
  assert.match(r.out, /Check that "database_id" is the id of this site's own database/);
});

// A bare `npx wrangler deploy` publishes the last build, wherever it was made.
test('a build made on another commit, or with uncommitted changes, doesn\'t go live through a bare wrangler deploy', async () => {
  const built = JSON.parse(withDeployGate('{"name":"x"}', `${'a'.repeat(40)}-dirty`));
  assert.equal(built.build.command, `${DEPLOY_GATE} --built-from ${'a'.repeat(40)}-dirty`);
  assert.equal(JSON.parse(withDeployGate('{"name":"x"}', 'not a commit; rm')).build.command, DEPLOY_GATE);
  const head = git('rev-parse', 'HEAD');
  assert.equal(buildSource(dir), head);
  const config = wrangler();
  // The gate reads the note `npm test` leaves in the site's own dist folder, so it runs from a copy whose
  // note says the tests passed on the very commit each build names. Without it, the untested build stops first.
  const copy = copySite(join(configs, 'gate-site'));
  mkdirSync(join(copy, 'dist'), { recursive: true });
  const gate = (from, env = {}) => {
    writeFileSync(join(copy, 'dist/.tests-passed'), `${from}\n`);
    writeFileSync(join(copy, 'dist/.build-passed'), 'The build finished.\n');
    return run(process.execPath, [join(copy, 'scripts/check-config.mjs'), '--test-without-sample-check', '--from-wrangler', '--built-from', from, '--config', config], { env: { WRANGLER_COMMAND: 'deploy', ...env } });
  };
  assert.equal((await gate(head)).code, 0);
  const other = await gate('b'.repeat(40));
  assert.equal(other.code, 1, other.out);
  assert.match(other.out, /The last build was made from another commit \(bbbbbbb\)/);
  assert.match(other.out, /Run npm run deploy instead/);
  const dirty = await gate(`${head}-dirty`);
  assert.equal(dirty.code, 1, dirty.out);
  assert.match(dirty.out, /changes that weren't committed/);
  // No variable passes either stop, since a bare deploy has no way to build again.
  const waived = await gate('b'.repeat(40), { DEPLOY_OUTSIDE_MAIN: '1' });
  assert.equal(waived.code, 1, waived.out);
  assert.match(waived.out, /The last build was made from another commit \(bbbbbbb\)/);
  assert.doesNotMatch(waived.out, /Warning: The last build was made from commit|DEPLOY_OUTSIDE_MAIN/);
  const waivedDirty = await gate(`${head}-dirty`, { DEPLOY_OUTSIDE_MAIN: '1' });
  assert.equal(waivedDirty.code, 1, waivedDirty.out);
});

// Something that signs Git in by itself must not make a private repository look public.
test('the private-repository check asks Git as a stranger, whatever the environment signs in with', async () => {
  github.answers.set(REPO, { git: 'signed-in', api: 404 });
  const home = mkdtempSync(join(tmpdir(), 'setup-checks-home-'));
  try {
    const host = new URL(github.env.GITHUB_GIT_URL).hostname;
    writeFileSync(join(home, '.netrc'), `machine ${host} login someone password made-up-token\n`);
    const signedIn = {
      HOME: home,
      GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.extraHeader', GIT_CONFIG_VALUE_0: 'Authorization: Basic bWFkZTp1cA==',
      GIT_CONFIG_PARAMETERS: "'http.extraheader=Authorization: Basic bWFkZTp1cA=='",
    };
    const r = await check(['--deploy', '--config', wrangler()], { env: signedIn });
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /is public/);
  } finally {
    rmSync(home, { recursive: true, force: true });
    github.answers.delete(REPO);
  }
});

test('when Git says public but GitHub\'s API says private, the deploy names the conflict and can be confirmed', async () => {
  github.answers.set(REPO, { git: 'public', api: { status: 200, body: { private: true, fork: false } } });
  try {
    const r = await check(['--deploy', '--config', wrangler()]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /GitHub gave two answers/);
    assert.doesNotMatch(r.out, /is public, so anyone/);
    assert.match(r.out, /REPO_PRIVATE_CONFIRMED/);
    const confirmed = await check(['--deploy', '--config', wrangler()], { env: { REPO_PRIVATE_CONFIRMED: '1' } });
    assert.equal(confirmed.code, 0, confirmed.out);
    assert.match(confirmed.out, /Going on because REPO_PRIVATE_CONFIRMED is 1/);
  } finally {
    github.answers.delete(REPO);
  }
});

// The word demo counts only as a whole part of the name.
test('a name that only contains the letters demo isn\'t taken for the demo', async () => {
  for (const name of ['pandemonium-party', 'academy-demolay-gala']) {
    const r = await check(['--deploy', '--config', wrangler({ name })]);
    assert.doesNotMatch(r.out, /includes the word demo/, name);
  }
  assert.match((await check(['--deploy', '--config', wrangler({ name: 'spring-demo-party' })])).out, /includes the word demo/);
});

// Cloudflare's build sets these for every command, so `npm run build && npm test` hands them to the tests.
test('the tests run the same inside Cloudflare\'s build', async () => {
  const cloudflare = { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: 'my-event-site', KEEP_SAMPLE_WORDS: 'Quillmere', REPO_PRIVATE_CONFIRMED: '1' };
  const env = { ...process.env, ...cloudflare };
  const seen = spawnSync(process.execPath, ['--import', './test/support/register.mjs', '-e', 'console.log(JSON.stringify(Object.keys(process.env).filter((k) => /^(WORKERS_CI|WRANGLER_|KEEP_SAMPLE|REPO_PRIVATE)/.test(k))))'], { cwd: root, env, encoding: 'utf8' });
  assert.equal(seen.stdout.trim(), '[]', seen.stderr);
  // The test that broke there: it builds a copy of the site the way a Cloudflare build command might.
  const suite = await run(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './test/support/register.mjs', '--test', '--test-reporter=tap', '--test-name-pattern=some other way than npm run build', 'test/host-copy-setup.test.mjs'], { cwd: root, env: cloudflare });
  assert.equal(suite.code, 0, suite.out.slice(-4000));
  // The reporter is named, since which one Node picks by itself depends on its version and the terminal.
  assert.match(suite.out, /^# pass 1\r?$/m);
});

// The wedding sample's venue, named alone in a page, is found next to other leftovers.
test('"Orchard Hall" left in a page is found with the sample\'s other words, but a real Orchard Hall alone passes', () => {
  const page = { 'content/pages/travel.md': 'Ten minutes from Orchard Hall by car.' };
  assert.deepEqual(findSampleLeftovers(page), []);
  assert.ok(findSampleLeftovers({ ...page, 'event.config.ts': 'Quillmere' }).some((f) => f.word === 'Orchard Hall'));
});

// Node before 22.18 can't read the site's .ts files, and Astro refuses Node 22 before 22.23.4. Neither one's
// own error says what to do.
test('an older Node is told which version to install, before any .ts file is read', async () => {
  const as = (v) => `data:text/javascript,Object.defineProperty(process,"versions",{value:{...process.versions,node:"${v}"}})`;
  for (const v of ['22.11.0', '22.18.0', '22.22.9', '22.23.3']) {
    const r = await run(process.execPath, ['--import', as(v), script, '--config', wrangler()]);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, new RegExp(`This site needs Node\\.js 22\\.23\\.4 or newer, and this terminal has Node\\.js ${v.replace(/\./g, '\\.')}`));
    assert.doesNotMatch(r.out, /ERR_UNKNOWN_FILE_EXTENSION/);
  }
  for (const v of ['22.23.4', '22.24.0']) {
    const r = await run(process.execPath, ['--import', as(v), script, '--config', wrangler()]);
    assert.doesNotMatch(r.out, /This site needs Node\.js/, v);
  }
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.engines.node, '>=22.23.4 <23 || >=23.6');
});

test('GitHub\'s check runs once for each pull request commit and stops a run a newer push replaced', { skip: KIT_ONLY }, () => {
  // Read with its line ends made plain, since Git on Windows may check the file out with CRLF.
  const yml = readFileSync(join(root, '.github/workflows/check.yml'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(yml, /push:\n\s+branches: \[main, release-check\]\n\s+pull_request:/);
  assert.match(yml, /concurrency:\n\s+group: .+\n\s+cancel-in-progress: true/);
  // Every action is pinned to a full commit, never a tag that can move.
  for (const [, ref] of yml.matchAll(/uses: [\w/-]+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/);
});

// The preview's gh-pages commit is public and says which commit of the kit it shows. These fail if a
// preview can be built from changes nobody committed, if publishing names a commit other than the one it
// was built from, or one GitHub's main doesn't have, if the public commit carries the Git name, email,
// time zone or signing key of whoever ran the script, or if the preview banner comes before a page's skip link.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './support/site-copy.mjs';
import { loadScript, withoutScript } from './support/sample-shape.mjs';

const { makeStatic, previewBanner, PREVIEW_SOURCE, sourceRefusals, sourceState } = await loadScript('build-preview.mjs');
const { FETCH_MAIN, KIT_IDENTITY, publish } = await loadScript('publish-preview.mjs');
const skip = withoutScript('build-preview.mjs', 'publish-preview.mjs');

const root = fileURLToPath(new URL('..', import.meta.url));
// The test's own commits need a name, which a test computer may not have set. The scripts must not use it.
const who = { GIT_AUTHOR_NAME: 'Test Maintainer', GIT_AUTHOR_EMAIL: 'maintainer@example.com', GIT_COMMITTER_NAME: 'Test Maintainer', GIT_COMMITTER_EMAIL: 'maintainer@example.com', TZ: 'Pacific/Auckland' };

let home;
before(() => { home = realpathSync(mkdtempSync(join(tmpdir(), 'preview-source-'))); });
after(() => rmSync(home, { recursive: true, force: true }));

/** A new repository with one commit on main, run with Git kept from finding any repository around it. */
function repoAt(name) {
  const dir = join(home, name);
  mkdirSync(dir, { recursive: true });
  const env = cleanEnv({ ...who, GIT_CEILING_DIRECTORIES: home });
  const git = (...args) => {
    const r = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}:\n${r.stderr}`);
    return r.stdout.trim();
  };
  git('init', '-q');
  git('symbolic-ref', 'HEAD', 'refs/heads/main');
  writeFileSync(join(dir, '.gitignore'), '/static-preview/\n.dev.vars\n');
  writeFileSync(join(dir, 'README.md'), 'The kit.\n');
  git('add', '.');
  git('commit', '-q', '-m', 'Start');
  return { dir, git, env };
}

test('a clean folder gives its commit, and every change Git shows is named', { skip }, () => {
  const { dir, git } = repoAt('state');
  const head = git('rev-parse', 'HEAD');
  assert.deepEqual(sourceState(dir), { commit: head, changes: [] });
  assert.deepEqual(sourceRefusals(sourceState(dir)), []);
  // Ignored files, like the passwords file and the preview itself, are never part of the build's copy.
  writeFileSync(join(dir, '.dev.vars'), 'ADMIN_PASSWORD=throwaway-1\n');
  mkdirSync(join(dir, 'static-preview'));
  writeFileSync(join(dir, 'static-preview/index.html'), '<p>Old preview</p>\n');
  assert.deepEqual(sourceState(dir).changes, []);
  writeFileSync(join(dir, 'README.md'), 'The kit, edited.\n');
  mkdirSync(join(dir, 'content/pages'), { recursive: true });
  writeFileSync(join(dir, 'content/pages/new.md'), '# Not committed\n');
  const state = sourceState(dir);
  assert.deepEqual(state.changes.sort(), ['README.md', 'content/pages/new.md']);
  const [why] = sourceRefusals(state);
  assert.match(why, /README\.md/);
  assert.match(why, /content\/pages\/new\.md/);
  assert.match(why, new RegExp(head.slice(0, 12)));
  // A preview folder inside the repository that isn't ignored doesn't count against itself.
  mkdirSync(join(dir, 'my-preview'));
  writeFileSync(join(dir, 'my-preview/index.html'), '<p>Preview</p>\n');
  assert.equal(sourceState(dir, { exclude: 'my-preview' }).changes.includes('my-preview/index.html'), false);
});

test('outside a repository, or before its first commit, there is no commit to name', { skip }, () => {
  const plain = join(home, 'plain');
  mkdirSync(plain);
  const ceiling = process.env.GIT_CEILING_DIRECTORIES;
  process.env.GIT_CEILING_DIRECTORIES = home;
  try {
    assert.equal(sourceState(plain).commit, null);
    assert.match(sourceRefusals(sourceState(plain))[0], /isn't a Git repository with a commit/);
    spawnSync('git', ['init', '-q'], { cwd: plain });
    assert.equal(sourceState(plain).commit, null);
  } finally {
    if (ceiling === undefined) delete process.env.GIT_CEILING_DIRECTORIES;
    else process.env.GIT_CEILING_DIRECTORIES = ceiling;
  }
});

/** A copy of the sample with only what build-preview.mjs reads before it builds, committed. */
function sampleSite(name) {
  const site = repoAt(name);
  for (const f of ['scripts/build-preview.mjs', 'scripts/sample-check.mjs', 'src/lib/validate.ts']) {
    mkdirSync(dirname(join(site.dir, f)), { recursive: true });
    cpSync(join(root, f), join(site.dir, f));
  }
  mkdirSync(join(site.dir, 'content/pages'), { recursive: true });
  mkdirSync(join(site.dir, 'src/demo'), { recursive: true });
  const config = { sample: true, siteName: 'Sample Celebration', placeLine: 'Quillmere', events: [{ slug: 'party', title: 'Party', place: 'The Quillmere Boathouse' }] };
  writeFileSync(join(site.dir, 'event.config.ts'), `export default ${JSON.stringify(config)};\n`);
  writeFileSync(join(site.dir, 'content/pages/travel.md'), '---\nsample: true  # The kit\'s sample page.\ntitle: Travel\n---\n\nStay nearby.\n');
  writeFileSync(join(site.dir, 'src/demo/guests.csv'), ['household_id,person_id,first,last,email,phone,demo_link', 'D01,D01-1,Lane,Example,lane@example.com,,A family'].join('\n') + '\n');
  site.git('add', '.');
  site.git('commit', '-q', '-m', 'Sample');
  return site;
}

test('the build stops before anything is built while a change isn\'t committed, unless asked to go on', { skip }, () => {
  const site = sampleSite('dirty-build');
  const out = join(site.dir, 'static-preview');
  const run = (...extra) => spawnSync(process.execPath, [join(site.dir, 'scripts/build-preview.mjs'), out, '--base', '/our-site/', ...extra], { cwd: site.dir, env: site.env, encoding: 'utf8' });
  writeFileSync(join(site.dir, 'content/pages/travel.md'), '---\nsample: true  # The kit\'s sample page.\ntitle: Travel\n---\n\nAn edit nobody committed.\n');
  const stopped = run();
  assert.equal(stopped.status, 1, stopped.stdout + stopped.stderr);
  assert.match(stopped.stderr, /Nothing was built/);
  assert.match(stopped.stderr, /content\/pages\/travel\.md/);
  assert.match(stopped.stderr, /--allow-uncommitted/);
  assert.doesNotMatch(stopped.stdout, /Building the sample site/);
  assert.equal(existsSync(out), false);
  // The copy has no packages, so the build itself stops at once. What matters is that it got past the check.
  const anyway = run('--allow-uncommitted');
  assert.match(anyway.stdout, /Building anyway/, anyway.stdout + anyway.stderr);
  assert.match(anyway.stdout, /Building the sample site/);
});

const page = skip ? '' : makeStatic('<!doctype html><html><head><meta charset="utf-8"><title>Sample</title></head><body><p>Hello</p></body></html>\n', { origin: 'http://localhost:1', lookup: () => undefined, banner: previewBanner() });

/** A finished preview folder, with the note build-preview.mjs writes of where it came from. */
function preview(name, source) {
  const dir = join(home, name);
  for (const [f, text] of Object.entries({ '.nojekyll': '', 'index.html': page, '404.html': page, 'home/index.html': page })) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
  if (source !== undefined) writeFileSync(join(dir, PREVIEW_SOURCE), typeof source === 'string' ? source : `${JSON.stringify(source)}\n`);
  return dir;
}

test('publishing names the commit the preview was built from, only once GitHub\'s main has it, and as the kit', { skip }, () => {
  const kit = repoAt('publish');
  const origin = join(home, 'publish-origin.git');
  spawnSync('git', ['init', '-q', '--bare', origin]);
  kit.git('remote', 'add', 'origin', origin);
  // The maintainer's own name and a signing setting that would fail, both of which must stay off gh-pages.
  kit.git('config', 'user.name', 'Test Maintainer');
  kit.git('config', 'user.email', 'maintainer@example.com');
  kit.git('config', 'commit.gpgsign', 'true');
  kit.git('config', 'gpg.program', join(home, 'no-such-signing-program'));
  const built = kit.git('rev-parse', 'HEAD');
  const was = Object.fromEntries(Object.keys(who).map((k) => [k, process.env[k]]));
  Object.assign(process.env, who);
  try {
    // No copy of GitHub's main yet: the message says how to fetch one.
    const dir = preview('built', { commit: built, uncommitted: false });
    assert.throws(() => publish(dir, kit.dir), (err) => /Nothing was published/.test(err.message) && err.message.includes(FETCH_MAIN));

    // GitHub's main doesn't have the commit the preview was built from.
    kit.git('-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'Only here');
    const localOnly = kit.git('rev-parse', 'HEAD');
    kit.git('push', '-q', origin, `${built}:refs/heads/main`);
    const fetch = FETCH_MAIN.split(' ').slice(1);
    kit.git(...fetch);
    const ahead = preview('ahead', { commit: localOnly, uncommitted: false });
    assert.throws(() => publish(ahead, kit.dir), (err) => /Nothing was published/.test(err.message) && err.message.includes(localOnly.slice(0, 12)) && err.message.includes(FETCH_MAIN));
    // A commit this repository has never seen is turned down the same way.
    assert.throws(() => publish(preview('unknown', { commit: 'a'.repeat(40), uncommitted: false }), kit.dir), /GitHub's main doesn't have/);
    assert.equal(spawnSync('git', ['rev-parse', '--verify', '-q', 'refs/heads/gh-pages'], { cwd: kit.dir }).status, 1);

    // Built with --allow-uncommitted, or with no note at all: never published.
    assert.throws(() => publish(preview('loose', { commit: built, uncommitted: true }), kit.dir), /--allow-uncommitted/);
    assert.throws(() => publish(preview('no-note'), kit.dir), new RegExp(PREVIEW_SOURCE.replace('.', '\\.')));
    assert.throws(() => publish(preview('bad-note', '{"commit":"HEAD","uncommitted":false}'), kit.dir), /doesn't name a commit/);

    // On main, HEAD has moved on since the build, and the message still names the build's own commit.
    const { commit } = publish(dir, kit.dir);
    const show = (format) => kit.git('log', '-1', `--format=${format}`, commit);
    assert.equal(show('%s'), `Static preview of the sample site, built from ${built}`);
    assert.equal(show('%an|%ae|%cn|%ce'), `${KIT_IDENTITY.name}|${KIT_IDENTITY.email}|${KIT_IDENTITY.name}|${KIT_IDENTITY.email}`);
    assert.match(show('%ad|%cd'), /^\S+ \S+ \d+ \S+ \d+ \+0000\|\S+ \S+ \d+ \S+ \d+ \+0000$/);
    assert.equal(show('%G?'), 'N');
    assert.doesNotMatch(kit.git('cat-file', '-p', commit), /maintainer|gpgsig/i);
    // The note stays off the branch.
    assert.deepEqual(kit.git('ls-tree', '-r', '--name-only', 'gh-pages').split('\n').sort(), ['.nojekyll', '404.html', 'home/index.html', 'index.html']);
    assert.equal(JSON.parse(readFileSync(join(dir, PREVIEW_SOURCE), 'utf8')).commit, built);
  } finally {
    for (const [k, v] of Object.entries(was)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('a page\'s skip link stays first, with the banner right after it', { skip }, () => {
  const opts = { origin: 'http://localhost:1', lookup: (p) => (p === '/' ? '' : undefined), banner: previewBanner({ links: [{ label: 'The door', href: '/' }] }) };
  const withSkip = makeStatic('<html><head><meta charset="utf-8"></head><body class="site-page">\n  <a class="skip" href="#main">Skip to the page</a>\n  <header><a href="/">Home</a></header><main id="main"><p>Hi</p></main></body></html>', opts);
  const skip = withSkip.indexOf('Skip to the page');
  const banner = withSkip.indexOf('class="kit-preview"');
  assert.ok(skip > 0 && banner > skip, withSkip);
  // No link of the banner's comes before the skip link, so a keyboard's first Tab still lands on it.
  assert.equal(withSkip.slice(0, skip).includes('<a href='), false);
  assert.ok(banner < withSkip.indexOf('<header>'));
  // A page with no skip link, like the door, opens with the banner.
  const door = makeStatic('<html><head><meta charset="utf-8"></head><body class="door-page"><a href="/lost-link/">Help</a></body></html>', opts);
  assert.ok(door.includes('<body class="door-page"><aside class="kit-preview"'), door);
});

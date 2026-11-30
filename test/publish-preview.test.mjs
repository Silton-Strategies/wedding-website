// The preview goes public the moment its gh-pages branch is pushed. These fail if scripts/publish-preview.mjs
// leaves out .nojekyll (GitHub Pages would then hide every style and font), changes a file on the way,
// touches the working folder or the branch the maintainer is on, publishes a folder that isn't a finished
// preview, or pushes anything itself.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './support/site-copy.mjs';
import { loadScript, withoutScript } from './support/sample-shape.mjs';

const { makeStatic, previewBanner, PREVIEW_SOURCE } = await loadScript('build-preview.mjs');
const { publish } = await loadScript('publish-preview.mjs');
const skip = withoutScript('build-preview.mjs', 'publish-preview.mjs');

const root = fileURLToPath(new URL('..', import.meta.url));
// The commits the script makes need a name, which a test computer may not have set.
const who = { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com' };
Object.assign(process.env, who);

let home;
let repo;
let origin;
let built;
const git = (...args) => {
  const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}:\n${r.stderr}`);
  return r.stdout.trim();
};
const page = skip ? '' : makeStatic('<!doctype html><html><head><meta charset="utf-8"><title>Sample</title></head><body><p>Hello</p></body></html>\r\n', { origin: 'http://localhost:1', lookup: () => undefined, banner: previewBanner() });
// A style sheet with Windows line endings, kept byte for byte whatever the repository's line-ending setting.
const css = 'body { color: #222; }\r\n';

/** A folder laid out the way build-preview.mjs writes one. */
function preview(name, { skip = [], extra = {} } = {}) {
  const dir = join(home, name);
  const files = { '.nojekyll': '', 'index.html': page, '404.html': page, 'home/index.html': page, '_astro/site.css': css, 'calendar/party.ics': 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n', [PREVIEW_SOURCE]: `${JSON.stringify({ commit: built, uncommitted: false })}\n`, ...extra };
  for (const [f, text] of Object.entries(files)) {
    if (skip.includes(f)) continue;
    mkdirSync(join(dir, f, '..'), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
  return dir;
}

/** Everything about the maintainer's own folder that publishing must leave alone. */
const state = () => ({ head: git('symbolic-ref', 'HEAD'), commit: git('rev-parse', 'HEAD'), status: git('status', '--porcelain', '--untracked-files=all'), staged: git('diff', '--cached', '--name-only'), log: git('log', '--format=%H', 'main') });

before(() => {
  if (skip) return;
  home = mkdtempSync(join(tmpdir(), 'publish-preview-'));
  repo = join(home, 'kit');
  origin = join(home, 'origin.git');
  spawnSync('git', ['init', '-q', '--bare', origin]);
  mkdirSync(repo);
  git('init', '-q');
  git('symbolic-ref', 'HEAD', 'refs/heads/main');
  // Settings that would change files on the way in if the script let Git's usual filters run.
  git('config', 'core.autocrlf', 'true');
  writeFileSync(join(repo, '.gitignore'), '/static-preview/\n');
  writeFileSync(join(repo, 'README.md'), 'The kit.\n');
  git('add', '.');
  git('commit', '-q', '-m', 'Start');
  git('remote', 'add', 'origin', origin);
  // GitHub's main has the commit the previews are built from.
  built = git('rev-parse', 'HEAD');
  git('push', '-q', 'origin', 'HEAD:refs/heads/main');
  git('fetch', '-q', 'origin', '+main:refs/remotes/origin/main');
  // A change the maintainer has staged and one they haven't, which must both still be there afterwards.
  writeFileSync(join(repo, 'README.md'), 'The kit, edited.\n');
  git('add', 'README.md');
  writeFileSync(join(repo, 'notes.txt'), 'Not committed.\n');
  mkdirSync(join(repo, 'scripts'));
  for (const f of ['build-preview.mjs', 'publish-preview.mjs']) cpSync(join(root, 'scripts', f), join(repo, 'scripts', f));
});
after(() => home && rmSync(home, { recursive: true, force: true }));

test('the preview becomes the one commit of gh-pages, dotfiles and bytes as they are, and nothing else changes', { skip }, () => {
  const dir = join(repo, 'static-preview');
  cpSync(preview('built'), dir, { recursive: true });
  const was = state();
  const first = publish(dir, repo);
  assert.deepEqual(state(), was);
  const files = git('ls-tree', '-r', '--name-only', 'gh-pages').split('\n').sort();
  assert.deepEqual(files, ['.nojekyll', '404.html', '_astro/site.css', 'calendar/party.ics', 'home/index.html', 'index.html']);
  assert.equal(git('rev-list', '--count', 'gh-pages'), '1');
  const stored = (file) => spawnSync('git', ['cat-file', 'blob', `gh-pages:${file}`], { cwd: repo, encoding: 'utf8' }).stdout;
  assert.equal(stored('_astro/site.css'), css);
  assert.equal(stored('index.html'), page);
  assert.equal(stored('.nojekyll'), '');
  // None of the source is carried onto the branch.
  assert.equal(files.includes('README.md') || files.some((f) => f.startsWith('scripts/')), false);

  // A refresh replaces the branch's one commit rather than adding to it.
  writeFileSync(join(dir, 'home/index.html'), page.replace('Hello', 'Hello again'));
  const second = publish(dir, repo);
  assert.equal(second.replaced, first.commit);
  assert.equal(git('rev-list', '--count', 'gh-pages'), '1');
  assert.deepEqual(state(), was);
});

test('run from the command line, it prints the push command and pushes nothing', { skip }, () => {
  const r = spawnSync(process.execPath, [join(repo, 'scripts/publish-preview.mjs'), preview('cli')], { cwd: repo, env: cleanEnv(who), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /git push --force origin gh-pages/);
  assert.match(r.stdout, /\.nojekyll included/);
  assert.equal(spawnSync('git', ['--git-dir', origin, 'branch', '--list', 'gh-pages'], { encoding: 'utf8' }).stdout.trim(), '');
});

test('a folder that isn\'t a finished preview is turned down and gh-pages is left as it was', { skip }, () => {
  const dir = preview('first');
  publish(dir, repo);
  const kept = git('rev-parse', 'gh-pages');
  const cases = [
    [preview('no-nojekyll', { skip: ['.nojekyll'] }), /\.nojekyll/],
    [preview('no-index', { skip: ['index.html'] }), /index\.html/],
    [preview('own-page', { extra: { 'about/index.html': '<!doctype html><p>Not from the preview builder.</p>' } }), /about\/index\.html/],
    [preview('live-form', { extra: { 'rsvp/index.html': page.replace('<p>Hello</p>', '<form action="/rsvp/"><button>Send</button></form>') } }), /rsvp\/index\.html/],
    [preview('a-repo', { extra: { '.git/HEAD': 'ref: refs/heads/main\n' } }), /Git folder/],
    [join(home, 'not-there'), /doesn't exist/],
  ];
  for (const [folder, why] of cases) {
    assert.throws(() => publish(folder, repo), (err) => /Nothing was published|doesn't exist/.test(err.message) && why.test(err.message), folder);
    assert.equal(git('rev-parse', 'gh-pages'), kept, folder);
  }
});

test('gh-pages checked out in a working folder is left alone', { skip }, () => {
  publish(preview('before-worktree'), repo);
  const kept = git('rev-parse', 'gh-pages');
  const worktree = join(home, 'pages-worktree');
  git('worktree', 'add', '-q', worktree, 'gh-pages');
  try {
    assert.throws(() => publish(preview('while-checked-out'), repo), /checked out/);
    assert.equal(git('rev-parse', 'gh-pages'), kept);
  } finally {
    git('worktree', 'remove', '--force', worktree);
  }
});

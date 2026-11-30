// The preview is served from /<repository name>/ on GitHub Pages, so pages built for / would load without
// styles and every link would break. These fail if npm run preview:pages, run with no --base, builds for
// any address other than the repository's own, or builds at all when it can't tell what that is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './support/site-copy.mjs';
import { loadScript, withoutScript } from './support/sample-shape.mjs';

const { pagesBase } = await loadScript('build-preview.mjs');
const skip = withoutScript('build-preview.mjs');

const root = fileURLToPath(new URL('..', import.meta.url));

// GitHub's SSH address, put together here so the privacy check doesn't read it as someone's email address.
const sshUser = ['git', 'github.com'].join('@');

test('the base comes from GITHUB_REPOSITORY first, then from any form of the origin remote\'s address', { skip }, () => {
  assert.equal(pagesBase({ repository: 'example-family/our-wedding', remote: 'https://github.com/example-family/other.git' }), '/our-wedding/');
  for (const remote of [
    'https://github.com/example-family/our-wedding.git',
    'https://github.com/example-family/our-wedding',
    'https://github.com/example-family/our-wedding/',
    `${sshUser}:example-family/our-wedding.git`,
    `ssh://${sshUser}/example-family/our-wedding.git`,
    'C:\\Users\\sam\\repos\\our-wedding.git',
  ]) assert.equal(pagesBase({ remote }), '/our-wedding/', remote);
  // A repository named after its owner's Pages address is served at the root.
  assert.equal(pagesBase({ repository: 'example-family/example-family.github.io' }), '/');
  for (const none of [{}, { repository: '', remote: '' }, { remote: '   ' }, { remote: 'https://example.com/our%20site' }]) assert.equal(pagesBase(none), undefined, JSON.stringify(none));
});

/** A throwaway copy of the sample with only what the script reads before it builds. */
function sampleSite() {
  // The real path, so Git's search for a repository stops at the folder around it on every system.
  const site = realpathSync(mkdtempSync(join(tmpdir(), 'preview-base-')));
  for (const f of ['scripts/build-preview.mjs', 'scripts/sample-check.mjs', 'src/lib/validate.ts']) {
    mkdirSync(dirname(join(site, f)), { recursive: true });
    cpSync(join(root, f), join(site, f));
  }
  mkdirSync(join(site, 'content/pages'), { recursive: true });
  mkdirSync(join(site, 'src/demo'), { recursive: true });
  const config = { sample: true, siteName: 'Sample Celebration', placeLine: 'Quillmere', events: [{ slug: 'party', title: 'Party', place: 'The Quillmere Boathouse' }] };
  writeFileSync(join(site, 'event.config.ts'), `export default ${JSON.stringify(config)};\n`);
  writeFileSync(join(site, 'content/pages/travel.md'), '---\nsample: true  # The kit\'s sample page.\ntitle: Travel\n---\n\nStay nearby.\n');
  writeFileSync(join(site, 'src/demo/guests.csv'), 'household_id,person_id,first,last,email,phone,demo_link\nD01,D01-1,Lane,Example,lane@example.com,,A family\n');
  return site;
}

// Without GITHUB_REPOSITORY, which GitHub's own runs set, and with Git kept from finding a repository around the folder.
const envFor = (site) => cleanEnv({ GIT_CEILING_DIRECTORIES: dirname(site) });

test('with no --base and no repository to read, the script asks for --base and builds nothing', { skip }, () => {
  const site = sampleSite();
  try {
    const out = join(site, 'preview-out');
    const r = spawnSync(process.execPath, [join(site, 'scripts/build-preview.mjs'), out], { cwd: site, env: envFor(site), encoding: 'utf8' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /Nothing was built/);
    assert.match(r.stderr, /--base \/brit-mitzvah-website\//);
    assert.equal(existsSync(out), false);
  } finally {
    rmSync(site, { recursive: true, force: true });
  }
});

test('with no --base, the origin remote\'s name is used, and a --base given is used as it is', { skip }, () => {
  const site = sampleSite();
  try {
    const env = envFor(site);
    const git = (...args) => spawnSync('git', args, { cwd: site, env, encoding: 'utf8' });
    assert.equal(git('init', '-q').status, 0);
    assert.equal(git('remote', 'add', 'origin', 'https://github.com/example-family/our-wedding.git').status, 0);
    // The copy has no packages, so the build itself stops at once. What matters is the address it was for.
    const run = (...extra) => spawnSync(process.execPath, [join(site, 'scripts/build-preview.mjs'), join(site, 'preview-out'), ...extra], { cwd: site, env, encoding: 'utf8' });
    const found = run();
    assert.match(found.stdout, /Building for the address \/our-wedding\//, found.stdout + found.stderr);
    const given = run('--base', '/another-name/');
    assert.doesNotMatch(given.stdout, /from the repository's name/, given.stdout + given.stderr);
    assert.doesNotMatch(given.stderr, /--base \/brit-mitzvah-website\//);
    assert.equal(existsSync(join(site, 'preview-out')), false);
  } finally {
    rmSync(site, { recursive: true, force: true });
  }
});

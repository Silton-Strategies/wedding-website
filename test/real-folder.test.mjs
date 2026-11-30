// On Windows the system's temporary folder is often given in its short form, like C:\Users\RUNNER~1, and a
// host's terminal can open their site's folder that way or through a linked folder. The local test server
// refuses every file under such a path, so npm run dev and npm run check:dev showed no page at all. A linked
// folder stands in for the short form here, so this runs the same on every system.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tempFolder } from '../scripts/real-folder.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** A link to a folder, made as a junction, which Windows lets anyone make. Other systems ignore the type. */
function linkedFolder(target) {
  const base = mkdtempSync(join(tmpdir(), 'spelling-'));
  const link = join(base, 'link');
  if (!target) mkdirSync((target = join(base, 'real')));
  symlinkSync(target, link, 'junction');
  return { base, link, real: realpathSync.native(link) };
}

test('npm run check:dev makes its copy by the temporary folder\'s real path, even when the system names it another way', () => {
  const { base, link, real } = linkedFolder();
  const saved = { TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, TMP: process.env.TMP };
  try {
    Object.assign(process.env, { TMPDIR: link, TEMP: link, TMP: link });
    assert.equal(tmpdir(), link, 'the system names the temporary folder by the link');
    const made = tempFolder('check-dev-');
    assert.equal(dirname(made), real);
    assert.match(basename(made), /^check-dev-/);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(base, { recursive: true, force: true });
  }
  const dev = readFileSync(join(root, 'scripts/check-dev.mjs'), 'utf8');
  assert.match(dev, /const copy = tempFolder\('check-dev-'\)/);
  assert.doesNotMatch(dev, /tmpdir\(\)/);
});

test('the site\'s Astro settings name its folder by the real path, even when it is opened through a link', () => {
  const { base, link } = linkedFolder(root);
  try {
    // Node keeps the link in the settings file's own address only with --preserve-symlinks, which is how the
    // address of a folder opened by its short form looks on Windows.
    const read = 'const c = (await import(process.argv[1])).default; console.log(JSON.stringify(c.root));';
    const r = spawnSync(process.execPath, ['--preserve-symlinks', '--input-type=module', '-e', read, pathToFileURL(join(link, 'astro.config.mjs')).href], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout.trim().split('\n').pop()), realpathSync.native(root));
  } finally {
    // The link goes first, so clearing up can never reach the site's own folder through it.
    unlinkSync(link);
    rmSync(base, { recursive: true, force: true });
  }
});

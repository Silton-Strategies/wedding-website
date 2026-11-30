// A host's site folder can sit under a link, like macOS's own /var, which is /private/var, or a folder a
// host moved and linked back. Node then runs a script from its real place, under another path than the one
// it was started with. Each script below only does its work when it's the one Node was started with, and
// these fail if it then quietly does nothing: no note that the tests ran (so Cloudflare won't publish), and
// no word from the preview scripts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanEnv, siteRoot } from './support/site-copy.mjs';
import { withoutScript } from './support/sample-shape.mjs';
import { KIT_TESTS } from '../scripts/record-tests.mjs';

const PREVIEW_SCRIPTS = ['build-preview.mjs', 'publish-preview.mjs'];

let home;
let linked;
before(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'scripts-through-links-')));
  const real = join(home, 'real');
  // A family's copy may have deleted the preview scripts, which the site never runs.
  const previews = withoutScript(...PREVIEW_SCRIPTS) ? [] : PREVIEW_SCRIPTS.map((f) => `scripts/${f}`);
  for (const f of ['scripts/record-tests.mjs', 'scripts/site-name.mjs', ...previews, 'scripts/sample-check.mjs', 'src/lib/validate.ts']) {
    cpSync(join(siteRoot, f), join(real, f));
  }
  // npm test leaves its note only beside the kit's own tests.
  for (const f of KIT_TESTS) cpSync(join(siteRoot, 'test', f), join(real, 'test', f));
  mkdirSync(join(real, 'dist'));
  linked = join(home, 'linked');
  // A junction, which Windows lets anyone make. Other systems ignore the type.
  symlinkSync(real, linked, 'junction');
});
after(() => rmSync(home, { recursive: true, force: true }));

// npm names the script it runs, and the note is left only at the end of `npm test`.
const node = (script, ...args) => spawnSync(process.execPath, [join(linked, script), ...args], { cwd: linked, env: cleanEnv({ npm_lifecycle_event: 'test' }), encoding: 'utf8' });

test('npm test leaves its note for Cloudflare when the site folder is reached through a link', () => {
  const r = node('scripts/record-tests.mjs');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(existsSync(join(home, 'real', 'dist', '.tests-passed')), true);
});

test('the preview scripts still run and answer when the site folder is reached through a link', { skip: withoutScript(...PREVIEW_SCRIPTS) }, () => {
  for (const script of PREVIEW_SCRIPTS.map((f) => `scripts/${f}`)) {
    // Started with no folder to work on, each one says how it's used and stops.
    const r = node(script);
    assert.equal(r.status, 1, `${script}:\n${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /^Usage: node scripts\//, script);
  }
});

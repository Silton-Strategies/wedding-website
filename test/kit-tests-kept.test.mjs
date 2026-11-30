// `npm test` runs whatever is in the test folder, and every way of publishing waits for it. A host who asks an
// assistant to remove the parts of the kit their site doesn't use may lose that folder, since the site never
// reads it. These fail if `npm test` could then pass with nothing checked and leave the note that lets a
// build go live.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanEnv, copySite, siteRoot } from './support/site-copy.mjs';
import { KIT_TESTS, TESTS_PASSED, missingTests } from '../scripts/record-tests.mjs';
import { KEPT_FOLDERS, TIDIED_FILES } from './support/host-shapes.mjs';

const { scripts } = JSON.parse(readFileSync(join(siteRoot, 'package.json'), 'utf8'));

/** A site folder with the scripts `npm test` needs, and a build folder for its note. */
function site() {
  const dir = mkdtempSync(join(tmpdir(), 'kit-tests-kept-'));
  for (const f of ['package.json', 'scripts/record-tests.mjs', 'scripts/site-name.mjs', 'scripts/sample-check.mjs', 'src/lib/validate.ts']) cpSync(join(siteRoot, f), join(dir, f));
  mkdirSync(join(dir, 'dist'));
  return dir;
}

/**
 * The test script from package.json, run the way npm runs it, with its reporter named, since which one Node picks
 * by itself depends on its version and the terminal.
 */
const pinned = scripts.test.replace(/--test(?= )/, '--test --test-reporter=tap');
const npmTest = (dir) => spawnSync(pinned, { cwd: dir, shell: true, encoding: 'utf8', env: cleanEnv({ npm_lifecycle_event: 'test' }) });

test('npm test stops, and leaves no note for a deploy, in a copy whose test folder is gone', () => {
  assert.notEqual(pinned, scripts.test, 'the test script in package.json no longer runs node --test, so this test runs something else');
  const dir = site();
  try {
    const r = npmTest(dir);
    assert.notEqual(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stderr, /The kit's tests didn't run, because the test folder is missing\./);
    assert.match(r.stderr, /Put the test folder back as the kit has it/);
    assert.equal(existsSync(join(dir, 'dist', TESTS_PASSED)), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('npm test stops when the kit\'s own tests are emptied or some are deleted, and names them', () => {
  const dir = site();
  try {
    mkdirSync(join(dir, 'test'));
    const [first, second, ...rest] = KIT_TESTS;
    writeFileSync(join(dir, 'test', first), '');
    for (const f of rest) cpSync(join(siteRoot, 'test', f), join(dir, 'test', f));
    const why = missingTests(dir);
    assert.ok(why?.includes(`test/${first}, test/${second}`), why);
    const r = spawnSync(process.execPath, [join(dir, 'scripts/record-tests.mjs')], { cwd: dir, encoding: 'utf8', env: cleanEnv({ npm_lifecycle_event: 'test' }) });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /these files in the test folder are missing or empty/);
    assert.equal(existsSync(join(dir, 'dist', TESTS_PASSED)), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('this copy holds every one of the kit\'s own tests, and a host\'s tidying never takes them or the demo', () => {
  assert.equal(missingTests(siteRoot), undefined);
  for (const folder of KEPT_FOLDERS) {
    assert.ok(existsSync(join(siteRoot, folder)), folder);
    assert.ok(!TIDIED_FILES.some((f) => f === folder || f.startsWith(`${folder}/`) || folder.startsWith(`${f}/`)), folder);
  }
});

test('a copy without the demo\'s folder stops the build with a plain message, not a bundler error', () => {
  const home = mkdtempSync(join(tmpdir(), 'kit-tests-kept-demo-'));
  try {
    const dir = copySite(join(home, 'site'));
    rmSync(join(dir, 'src/demo'), { recursive: true, force: true });
    const r = spawnSync(process.execPath, [join(dir, 'scripts/check-config.mjs')], { cwd: dir, encoding: 'utf8', env: cleanEnv() });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout + r.stderr, /src\/demo\/seed\.ts and src\/demo\/guests\.csv are missing\. The site's code needs the src\/demo folder to build/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

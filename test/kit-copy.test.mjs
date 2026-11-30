// The checks that run only in the kit itself run the whole suite again in nine made-up host copies, which can
// take twenty minutes. An assistant may start a family's site from a clone of the kit's own repository, and
// there the few minutes' `npm run check` the docs promise would take that long. This fails if a clone of the
// kit on a computer counts as the kit itself, or if GitHub's check in the kit's repositories stops counting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { KIT_ONLY } from './support/sample-shape.mjs';

test('only the workspace and GitHub\'s check in the kit\'s own repositories count as the kit', { skip: KIT_ONLY }, () => {
  const home = mkdtempSync(join(tmpdir(), 'kit-copy-'));
  try {
    // A clone of the kit's own repository, outside the maintainers' workspace, still holding the sample.
    const dir = copySite(join(home, 'site'));
    execFileSync('git', ['init', '-q', '-b', 'main', dir]);
    execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'https://github.com/Silton-Strategies/brit-mitzvah-website.git']);
    const kitCopy = (env) => execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './test/support/register.mjs', '--input-type=module', '-e', "console.log((await import('./test/support/sample-shape.mjs')).kitCopy)"], { cwd: dir, env: cleanEnv(env), encoding: 'utf8' }).trim();
    assert.equal(kitCopy({}), 'false', 'a clone on a computer');
    assert.equal(kitCopy({ GITHUB_REPOSITORY: 'example-family/spring-party' }), 'false', 'GitHub\'s check in a family\'s copy');
    assert.equal(kitCopy({ GITHUB_REPOSITORY: 'Silton-Strategies/wedding-website' }), 'true', 'GitHub\'s check in the kit\'s own repository');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

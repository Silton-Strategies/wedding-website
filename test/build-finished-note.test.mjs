// The privacy check is the build's last step, and the note it leaves is how a deploy knows the build finished.
// These fail if a build whose privacy check stopped could still carry that note, so that tests run after it,
// as with `npm run build; npm test`, would let a guest's phone number in a public file go live.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILD_PASSED } from '../scripts/record-tests.mjs';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

test('the privacy check leaves the build-finished note only when it passes, and takes an older one away when it stops', () => {
  const dir = mkdtempSync(join(tmpdir(), 'build-finished-'));
  try {
    mkdirSync(join(dir, 'dist', 'client'), { recursive: true });
    mkdirSync(join(dir, 'content', 'pages'), { recursive: true });
    writeFileSync(join(dir, 'event.config.ts'), 'export default {};\n');
    writeFileSync(join(dir, 'content', 'pages', 'faq.md'), 'Write to us at hosts@example.com.\n');
    writeFileSync(join(dir, 'dist', 'client', 'site.css'), 'body{}\n');
    execFileSync('git', ['init', '-q', dir]);
    const check = () => spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    const note = join(dir, 'dist', BUILD_PASSED);

    const passed = check();
    assert.equal(passed.status, 0, passed.stdout + passed.stderr);
    assert.equal(existsSync(note), true);

    // A plain file in the build is public without a sign-in, so the build stops and its note is gone.
    writeFileSync(join(dir, 'dist', 'client', 'contact.txt'), 'made-up notes\n');
    const stopped = check();
    assert.equal(stopped.status, 1, stopped.stdout + stopped.stderr);
    assert.match(stopped.stderr, /dist\/client\/contact\.txt would be public without a sign-in/);
    assert.equal(existsSync(note), false);

    // With no build folder, as in GitHub's check, there is no build to vouch for.
    rmSync(join(dir, 'dist'), { recursive: true });
    assert.equal(check().status, 0);
    assert.equal(existsSync(note), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

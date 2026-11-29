// The privacy check stops a guest list saved as a compressed archive, which it can't read inside, and lets
// only the made-up demo guest list through as a spreadsheet. These fail if a real list could get past
// either way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

function run(files) {
  const dir = mkdtempSync(join(tmpdir(), 'archive-files-'));
  try {
    for (const [f, text] of Object.entries({ 'event.config.ts': 'export default {};\n', ...files })) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    execFileSync('git', ['init', '-q', dir]);
    // -f, as GitHub's Upload files button does: it ignores .gitignore.
    execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a compressed archive anywhere but public/ stops the check, and Git ignores each kind', () => {
  for (const f of ['guests.tar.gz', 'backup/list.tgz', 'list.tar', 'list.bz2', 'list.xz']) {
    const r = run({ [f]: 'guest list\nAvery,avery@example.com\n' });
    assert.equal(r.code, 1, `${f}: ${r.out}`);
    assert.ok(r.out.includes(`${f} is a document or a zip file`), r.out);
  }
  const ignored = readFileSync(fileURLToPath(new URL('../.gitignore', import.meta.url)), 'utf8').split(/\r?\n/);
  for (const ending of ['gz', 'tgz', 'tar', 'bz2', 'xz']) assert.ok(ignored.includes(`*.${ending}`), ending);
});

test('only the demo guest list itself may be a spreadsheet in src/demo', () => {
  assert.equal(run({ 'src/demo/guests.csv': 'household_name\nThe Example Family\n' }).code, 0);
  for (const f of ['src/demo/real-guests.xlsx', 'src/demo/guests-final.csv', 'src/demo/old/guests.csv']) {
    const r = run({ [f]: 'household_name\n' });
    assert.equal(r.code, 1, f);
    assert.ok(r.out.includes(`${f} looks like a spreadsheet`), r.out);
  }
});

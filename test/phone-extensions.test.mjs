// A guest's work number often carries an extension, written right after the last digits as x, ext or a
// word joined with an underscore. Written that way, it must not hide the number from the privacy check (scripts/check-private.mjs), which would
// otherwise let a guest's number go out on the site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

function check(line) {
  const dir = mkdtempSync(join(tmpdir(), 'phone-ext-'));
  try {
    mkdirSync(join(dir, 'content/pages'), { recursive: true });
    writeFileSync(join(dir, 'event.config.ts'), 'export default {};\n');
    writeFileSync(join(dir, 'content/pages/faq.md'), `${line}\n`);
    execFileSync('git', ['init', '-q', dir]);
    execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    return spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' }).status;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a phone number with an extension written right after it is still caught', () => {
  // Built from parts, so this file holds no real-looking number for the check to find.
  const us = `612-${'734'}-2291`;
  const uk = `020 ${'71'}23 ${'45'}67`;
  for (const line of [`Call ${us}x204.`, `Call ${us}ext12.`, `Call ${us}ext.12.`, `Call ${us}X2.`, `Call ${us}_home.`, `Call ${uk}x2.`]) {
    assert.equal(check(line), 1, line);
  }
});

test('a long id that only starts like a phone number still passes', () => {
  assert.equal(check(`Order ${'61273'}42291xyz shipped.`), 0);
});

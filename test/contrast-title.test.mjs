// The title color also colors small text, like the current menu link and small headings, so the contrast
// check (scripts/check-contrast.mjs) holds it to the 4.5 to 1 that reading text needs. A host's own theme
// with a faint title must not pass the build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-contrast.mjs', import.meta.url));

test('a theme whose title is only 3.5 to 1 on its background fails the contrast check', () => {
  const dir = mkdtempSync(join(tmpdir(), 'contrast-'));
  try {
    mkdirSync(join(dir, 'scripts'));
    mkdirSync(join(dir, 'src/themes'), { recursive: true });
    copyFileSync(script, join(dir, 'scripts/check-contrast.mjs'));
    const ground = { background: '#FFFFFF', text: '#111111', title: '#888888', label: '#333333', ornament: '#EEEEEE', edge: '#555555', focus: '#111111', button: '#111111', buttonText: '#FFFFFF', accent: '#111111' };
    writeFileSync(join(dir, 'src/themes/faint.ts'), `export default ${JSON.stringify({ name: 'Faint', grounds: { light: ground, dark: ground, deep: ground } })};\n`);
    const r = spawnSync(process.execPath, ['scripts/check-contrast.mjs'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /FAIL Faint, light: title #888888 on background #FFFFFF is 3\.\d\d to 1, needs 4\.5/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

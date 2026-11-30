// The site knows a theme only by its line in src/themes/index.ts. An update that copies the kit's index.ts
// over a host's own drops their theme's line, and a theme file deleted while its line stays stops the build
// with an error a host can't follow. These fail if either could pass the config check, or if the message
// named the wrong file.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import config from '../event.config.ts';
import { copySite, cleanEnv } from './support/site-copy.mjs';

let home;
let dir;
before(() => {
  home = mkdtempSync(join(tmpdir(), 'theme-list-'));
  dir = copySite(join(home, 'site'));
});
after(() => rmSync(home, { recursive: true, force: true }));

const check = () => spawnSync(process.execPath, [join(dir, 'scripts/check-config.mjs'), '--test-without-sample-check'], { cwd: dir, encoding: 'utf8', env: cleanEnv() });
const pick = (theme) => writeFileSync(join(dir, 'event.config.ts'), `export default ${JSON.stringify({ ...config, theme })};\n`);

test('a theme file that isn\'t in the list in src/themes/index.ts is named, and stops the check once it is picked', () => {
  copyFileSync(join(dir, `src/themes/${config.theme}.ts`), join(dir, 'src/themes/harvest.ts'));
  try {
    pick(config.theme);
    const unused = check();
    assert.equal(unused.status, 0, unused.stdout + unused.stderr);
    assert.match(unused.stdout + unused.stderr, /src\/themes\/harvest\.ts is there but not in the list in src\/themes\/index\.ts/);
    pick('harvest');
    const picked = check();
    assert.equal(picked.status, 1, picked.stdout + picked.stderr);
    assert.match(picked.stderr, /event\.config\.ts picks the theme "harvest", but src\/themes\/harvest\.ts is there but not in the list in src\/themes\/index\.ts/);
    assert.doesNotMatch(picked.stderr, /there is no theme called "harvest"/);
  } finally {
    rmSync(join(dir, 'src/themes/harvest.ts'), { force: true });
    pick(config.theme);
  }
});

test('a theme listed in src/themes/index.ts whose file is gone stops the check with the file\'s name', () => {
  const file = join(dir, `src/themes/${config.theme}.ts`);
  const kept = readFileSync(file, 'utf8');
  rmSync(file);
  try {
    const r = check();
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, new RegExp(`src/themes/index\\.ts lists the theme "${config.theme}", but src/themes/${config.theme}\\.ts isn't there`));
    assert.doesNotMatch(r.stderr, /there is no theme called/);
  } finally {
    writeFileSync(file, kept);
  }
  assert.equal(check().status, 0);
});

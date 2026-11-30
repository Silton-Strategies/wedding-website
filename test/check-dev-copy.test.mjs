// `npm run check:dev` runs the local test server on a copy of the site in the system's temporary folder.
// These fail if that copy could take along a host's own files that the repository leaves out, like a guest
// spreadsheet, or if a run stopped partway could leave the copy behind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copySite, cleanEnv } from './support/site-copy.mjs';

// Windows has no signal that asks a program to stop and tidy up, so a stopped run there ends at once.
test('the local check copies only the site, and deletes its copy when it is stopped partway', { skip: process.platform === 'win32' && 'Windows stops a program without letting it tidy up', timeout: 120_000 }, async () => {
  const home = mkdtempSync(join(tmpdir(), 'check-dev-copy-'));
  try {
    const dir = copySite(join(home, 'site'));
    writeFileSync(join(dir, 'guests.csv'), 'first,last\nRiley,Lakeside\n');
    writeFileSync(join(dir, 'personal-links.txt'), 'made-up links\n');
    // A host's copy may have no content folder at all.
    mkdirSync(join(dir, 'content'), { recursive: true });
    writeFileSync(join(dir, 'content', 'guest-list.xlsx'), 'not a real sheet');
    const temp = join(home, 'tmp');
    mkdirSync(temp);
    const child = spawn(process.execPath, [join(dir, 'scripts/check-dev.mjs')], { cwd: dir, env: cleanEnv({ TMPDIR: temp, TEMP: temp, TMP: temp }), stdio: 'ignore' });
    const exited = new Promise((done) => child.once('exit', (code, signal) => done({ code, signal })));
    // The copy is made before the test server starts, which takes several seconds more.
    let copy;
    for (let i = 0; i < 200 && !copy; i++) {
      await new Promise((r) => setTimeout(r, 100));
      const made = readdirSync(temp).find((f) => f.startsWith('check-dev-'));
      if (made && existsSync(join(temp, made, 'node_modules'))) copy = join(temp, made);
    }
    assert.ok(copy, 'the check made its copy');
    for (const f of ['guests.csv', 'personal-links.txt', 'content/guest-list.xlsx']) assert.equal(existsSync(join(copy, f)), false, f);
    for (const f of ['event.config.ts', 'astro.config.mjs', 'src/demo/guests.csv']) assert.equal(existsSync(join(copy, f)), true, f);
    child.kill('SIGTERM');
    const end = await exited;
    assert.notEqual(end.code, 0, JSON.stringify(end));
    assert.equal(existsSync(copy), false, 'the copy is gone');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

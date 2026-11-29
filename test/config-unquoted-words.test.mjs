// A host editing event.config.ts on GitHub's website may type a switch as public: yes, with no quote marks.
// Node then stops with "yes is not defined", which doesn't say what to type instead. This fails if the
// check goes back to that.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copySite, cleanEnv } from './support/site-copy.mjs';

function check(cwd) {
  const child = spawn(process.execPath, [join(cwd, 'scripts/check-config.mjs')], { cwd, env: cleanEnv() });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

test('a switch typed as yes, with no quote marks, gets a plain message with its line', async () => {
  const copy = copySite(join(mkdtempSync(join(tmpdir(), 'unquoted-words-')), 'site'));
  try {
    const file = join(copy, 'event.config.ts');
    // A line added right after the opening one, so this works on any host's config, whatever its layout.
    const lines = readFileSync(file, 'utf8').split('\n');
    const at = lines.findIndex((l) => /export default/.test(l)) + 1;
    lines.splice(at, 0, '  showNameOnDoor: yes,');
    writeFileSync(file, lines.join('\n'));
    const r = await check(copy);
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes(`because the word yes on line ${at + 1}:\n      showNameOnDoor: yes,\n`), r.out);
    assert.match(r.out, /takes true or false, in lowercase with no quote marks, like public: false/);
  } finally {
    rmSync(join(copy, '..'), { recursive: true, force: true });
  }
});

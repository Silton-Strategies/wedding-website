// A host may delete the kit's own docs, its sample settings file and its preview scripts once their site is
// set up, and rewrite START-HERE.md and README.md as notes of their own, which may name their guest password.
// The site never reads any of these, so every test that names one of them has to pass in such a copy, or
// every publish there stops. The same tests must never print the host's password in a build log or suggest
// adding it to the kit's list of published passwords, which would close the host's own door.
//
// host-copy.test.mjs runs the whole suite in a copy tidied the same way. This runs only the tests that name
// one of those files, so a test that comes to need one fails here in seconds. Like host-copy.test.mjs, it
// guards the kit's own tests, so it runs only in the kit (support/sample-shape.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { copySite, cleanEnv } from './support/site-copy.mjs';
import { kitCopy } from './support/sample-shape.mjs';
import { REWRITTEN_FILES, TIDIED_FILES, hostNote } from './support/host-shapes.mjs';
import { GUEST } from './support/passwords.mjs';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function run(cmd, args, { cwd, env }) {
  const child = spawn(cmd, args, { cwd, env });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

test('the tests that name a kit file the site never reads pass once a host deletes it, and never print the host\'s password', { skip: !kitCopy && 'this copy is a host\'s own, and this checks the kit\'s tests', timeout: 600_000 }, async () => {
  const home = mkdtempSync(join(tmpdir(), 'host-copy-tidied-'));
  try {
    const dir = copySite(join(home, 'site'));
    for (const f of TIDIED_FILES) rmSync(join(dir, f), { recursive: true, force: true });
    for (const f of REWRITTEN_FILES) writeFileSync(join(dir, f), hostNote(GUEST));
    const names = new RegExp([...TIDIED_FILES, ...REWRITTEN_FILES].map((f) => escape(basename(f))).join('|'));
    const tests = readdirSync(join(dir, 'test'))
      .filter((f) => f.endsWith('.test.mjs') && !['host-copy.test.mjs', basename(import.meta.filename)].includes(f))
      .filter((f) => names.test(readFileSync(join(dir, 'test', f), 'utf8')))
      .map((f) => `test/${f}`);
    assert.ok(tests.includes('test/published-passwords.test.mjs'), tests.join('\n'));
    const r = await run(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', './test/support/register.mjs', '--test', '--test-reporter=dot', ...tests], { cwd: dir, env: cleanEnv() });
    // The output is checked for the password before anything prints it, so a failure here can't leak it either.
    const leaked = r.out.includes(GUEST);
    const out = r.out.split(GUEST).join('[the host\'s password]');
    assert.equal(leaked, false, `a test printed the guest password from the host's own notes:\n${out.slice(-6000)}`);
    assert.doesNotMatch(out, /add (?:it|them) to GUIDE_PASSWORDS/i, 'a test suggested adding a password of the host\'s to the kit\'s published list');
    const failed = [...new Set(out.split('\n').filter((l) => l.includes('✖')).map((l) => l.trim()))].join('\n');
    assert.equal(r.code, 0, `failed:\n${failed}\n\n${out.slice(-6000)}`);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

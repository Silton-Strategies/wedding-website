// Runs scripts/check-private.mjs in throwaway Git copies. These fail if a guest list or a guest's contact
// details could sit in the repository unnoticed, if a matched address or number were printed in a build
// log, or if a site with no photos folder could no longer build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

/** Makes a Git copy holding these files, tracks them all, and runs the check there. */
function run(files, { git = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'check-private-'));
  try {
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    if (git) {
      execFileSync('git', ['init', '-q', dir]);
      // -f, as GitHub's Upload files button does: it ignores .gitignore.
      execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    }
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const site = { 'event.config.ts': 'export default {};\n', 'content/pages/faq.md': 'Write to us at hosts@example.com or call 555-0123.\n' };

test('a site with only example contacts passes, even with no photos folder', () => {
  const r = run(site);
  assert.equal(r.code, 0, r.out);
});

test('a spreadsheet anywhere in the repository stops the build, except the made-up demo guests', () => {
  for (const f of ['guests.csv', 'lists/My Guest List.xlsx', 'old.numbers', 'rsvp.tsv', 'a.ods', 'b.xls']) {
    const r = run({ ...site, [f]: 'name\nA\n' });
    assert.equal(r.code, 1, f);
    assert.match(r.out, /looks like a spreadsheet/);
  }
  assert.equal(run({ ...site, 'src/demo/guests.csv': 'name,email\nA,a@example.com\n' }).code, 0);
});

test('an email or phone in any tracked file stops the build, and the log names only the file and line', () => {
  // Put together here, so this file itself holds no address or number for the check to find.
  const contact = `Ask pat.real${'@'}mailbox.invalid or call (612) ${'734'}-2291`;
  const r = run({ ...site, 'notes/todo.txt': `first line\n${contact}\n` });
  assert.equal(r.code, 1);
  assert.match(r.out, /notes\/todo\.txt, line 2, has an email address/);
  assert.match(r.out, /notes\/todo\.txt, line 2, has what looks like a phone number/);
  assert.doesNotMatch(r.out, /pat\.real|734/);
});

test('an international phone number written with + is caught, and the example numbers pass', () => {
  const r = run({ ...site, 'notes/abroad.txt': `Call +44 ${'7700'} 900123 or +1 555-0123\n` });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /notes\/abroad\.txt, line 1, has what looks like a phone number/);
  assert.equal(run({ ...site, 'notes/ok.txt': 'Call +1 555-0123, or +1 (555) 010-0199. Version 1.2.3+20270101.\n' }).code, 0);
});

test('without Git, the site\'s own folders are still checked', () => {
  const r = run({ ...site, 'content/guests.csv': 'name\nA\n' }, { git: false });
  assert.equal(r.code, 1);
  assert.match(r.out, /content\/guests\.csv looks like a spreadsheet/);
});

test('only example.com, example.org and example.net themselves pass the email rule, not a longer name that starts the same', () => {
  const at = '@';
  for (const fine of [`sam${at}example.com.`, `sam${at}example.org, or`, `(sam${at}example.net)`]) assert.equal(run({ 'notes.md': `Write to ${fine}\n` }).code, 0, fine);
  for (const real of [`sam${at}example.com.au`, `sam${at}example.co.uk`, `sam${at}example-family.com`]) assert.equal(run({ 'notes.md': `Write to ${real}\n` }).code, 1, real);
});

test('a phone number written with two marks between its parts is caught, and the examples still pass', () => {
  // Built from parts, so this file holds no real-looking number for the check to find. No phone has the 299
  // area code, so the US ones can't ring anyone.
  for (const real of [`+44 (0)20 ${'71'}23 ${'45'}67`, `+1 (299) 734-${'22'}91`, `299 - 734 - ${'22'}91`]) assert.equal(run({ 'notes.md': `Call ${real}\n` }).code, 1, real);
  for (const fine of ['+44 (0)20 7946 0018', '+1 (612) 555-0123', '612 - 555 - 0123', 'Pages 200 - 300']) assert.equal(run({ 'notes.md': `Call ${fine}\n` }).code, 0, fine);
});

test('every kind of spreadsheet the privacy check stops is ignored by Git too, so it isn\'t committed by mistake', () => {
  const ignored = readFileSync(fileURLToPath(new URL('../.gitignore', import.meta.url)), 'utf8').split(/\r?\n/);
  for (const ending of ['csv', 'tsv', 'xlsx', 'xlsm', 'xls', 'ods', 'numbers']) assert.ok(ignored.includes(`*.${ending}`), ending);
});

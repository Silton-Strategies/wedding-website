// Runs scripts/check-private.mjs on details written in shapes hosts and their tools really use: the signing
// key copied out with no name next to it, a US number with its last digits in pairs, a UK number with the 0
// written apart, and an email address with quote marks, a space or percent codes in it. These fail if one of
// them could reach the repository past the check, if the sample's own words started to stop it, or if the
// message for a new file told the hosts to delete it from a repository it was never in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

/** Runs the check on a site holding these files, in a Git copy where only `add` are added. */
function run(files, { add = Object.keys(files) } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'private-check-shapes-'));
  try {
    for (const [f, text] of Object.entries({ 'event.config.ts': 'export default {};\n', ...files })) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    execFileSync('git', ['init', '-q', dir]);
    if (add.length) execFileSync('git', ['-C', dir, 'add', '-f', ...add]);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Made fresh for each run, the way the site makes its own (src/lib/auth.ts), so no key is written in this file.
const key = randomBytes(32).toString('base64url');
const page = (lines) => ({ 'content/pages/travel.md': `---\ntitle: Travel\n---\n\n${lines.join('\n')}\n` });

test('the signing key copied out with no name next to it stops the check', () => {
  const forms = {
    'a file of the key alone': `${key}\n`,
    'a table with only the value column': `┌─────────────────────────────────────────────┐\n│ value                                       │\n├─────────────────────────────────────────────┤\n│ ${key} │\n└─────────────────────────────────────────────┘\n`,
    'JSON with only the value': JSON.stringify([{ results: [{ value: key }], success: true }], null, 2),
    'value: and the key': `value: ${key}\n`,
  };
  for (const [form, text] of Object.entries(forms)) {
    const r = run({ 'notes/settings.txt': text });
    assert.equal(r.code, 1, `${form}: ${r.out}`);
    assert.match(r.out, /notes\/settings\.txt is a copy of a database/, form);
    assert.ok(!r.out.includes(key), `${form}: the key itself is never printed`);
  }
  // A long id that isn't the key's length, or one with no value name near it, passes.
  assert.equal(run({ 'notes/ids.txt': `Order reference ${key}\nvalue: ${key.slice(0, 40)}\n` }).code, 0);
});

// Each detail is put together from its parts, so this file itself holds none for the check to find.
test('a phone number with its last digits in pairs, or a UK number with its 0 apart, is caught', () => {
  for (const number of [['404', '867', '53', '09'].join(' '), ['0', '20', '7123', '4567'].join(' '), ['0', '161', '123', '4567'].join(' ')]) {
    const r = run(page([`Call ${number} if you're lost.`]));
    assert.equal(r.code, 1, `${number}: ${r.out}`);
    assert.match(r.out, /has what looks like a phone number/, number);
  }
});

test('an email address with quote marks, a space after the @ or percent codes is caught', () => {
  const at = '@';
  const coded = (dot) => ['jane', '%40', 'gmail', dot, 'com'].join('');
  for (const address of [`"jane"${at}gmail.com`, coded('%2E'), `jane${at} gmail.com`, `mailto:${coded('%2e')}`]) {
    const r = run(page([`Write to ${address} with questions.`]));
    assert.equal(r.code, 1, `${address}: ${r.out}`);
    assert.match(r.out, /has an email address/, address);
  }
});

test('everyday page text that only looks like these still passes', () => {
  const r = run(page([
    'Scores were 0 10 20 30 40 at the end.',
    'Doors open at 6, dinner at 7 and dancing from 8 to 11.',
    'Party @ the boathouse. Rooms 12 to 40 are ours.',
    'The value of a good umbrella: priceless.',
    'Ask at the desk, room 0 12, for the key.',
    `Write to "rsvp"${'@'}example.com, or noreply${'@'} example.org, and nobody reads it.`,
  ]));
  assert.equal(r.code, 0, r.out);
});

test('a new file Git hasn\'t been told about is to be deleted or moved, not deleted from the repository', () => {
  const r = run({ 'notes/guests.xlsx': 'not really a spreadsheet' }, { add: ['event.config.ts'] });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /notes\/guests\.xlsx looks like a spreadsheet, and the repository should never hold one\. Delete it, or move it out of this folder, so it never goes into the repository, then import/);
  const tracked = run({ 'notes/guests.xlsx': 'not really a spreadsheet' });
  assert.match(tracked.out, /Delete it from the repository, then import/);
});

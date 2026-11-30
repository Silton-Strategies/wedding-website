// Runs scripts/check-private.mjs in throwaway Git copies. These fail if an email written with an HTML code for
// its @, or a phone number split by a tab or the long mark ー a Japanese keyboard types, could reach the
// repository unnoticed, if a host's own email in event.config.ts were sent to a made-up example.com address
// instead of admin Settings, or if a photo heavier than the guides ask passed without a word.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

function run(files) {
  const dir = mkdtempSync(join(tmpdir(), 'check-private-marks-'));
  try {
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    execFileSync('git', ['init', '-q', dir]);
    execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const site = { 'event.config.ts': 'export default {};\n' };
// Built from parts, so this file holds no real-looking number or address for the check to find.
const digits = ['404', '872', '3311'];
const mailbox = 'pat.real';
const domain = 'mailbox.invalid';

test('an email written with an HTML code for its @ is caught', () => {
  for (const at of ['&#64;', '&#x40;', '&#X40', '&commat;']) {
    const r = run({ ...site, 'content/pages/contact.md': `Write to ${mailbox}${at}${domain}\n` });
    assert.equal(r.code, 1, at);
    assert.match(r.out, /content\/pages\/contact\.md, line 1, has an email address/, at);
  }
  // The examples still pass, written either way.
  assert.equal(run({ ...site, 'content/pages/contact.md': 'Write to hosts&#64;example.com. Room &#35;12.\n' }).code, 0);
});

test('a phone number split by tabs or by ー is caught', () => {
  for (const mark of ['\t', 'ー']) {
    const r = run({ ...site, 'content/pages/contact.md': `Call ${digits.join(mark)}\n` });
    assert.equal(r.code, 1, JSON.stringify(mark));
    assert.match(r.out, /content\/pages\/contact\.md, line 1, has what looks like a phone number/);
  }
  assert.equal(run({ ...site, 'content/pages/contact.md': 'Call\t555-0123.\n' }).code, 0);
});

test('an email in event.config.ts is sent to admin Settings, not to a made-up address', () => {
  const r = run({ 'event.config.ts': `export default { contact: 'Rina at ${mailbox}@${domain}' };\n` });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /event\.config\.ts, line 1, has an email address\. Remove it\. If it's yours, for guests to reach you, type it in admin Settings, under "How guests can reach you"/);
  assert.doesNotMatch(r.out, /event\.config\.ts[^\n]*use one at example\.com/);
  const phone = run({ 'event.config.ts': `export default { contact: 'Rina, ${digits.join('-')}' };\n` });
  assert.match(phone.out, /event\.config\.ts, line 1, has what looks like a phone number[^\n]*type it in admin Settings/);
  // A page keeps its own advice.
  assert.match(run({ ...site, 'content/pages/contact.md': `Write to ${mailbox}@${domain}\n` }).out, /Remove it, or use one at example\.com\./);
});

test('a photo over 200 KB is named in a warning, and the check still passes', () => {
  // A PNG's first bytes and nothing hidden, padded to the size, which is all the check reads.
  const png = (kb) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(kb * 1024 - 8)]).toString('latin1');
  const files = (kb) => {
    const dir = mkdtempSync(join(tmpdir(), 'check-private-photo-'));
    try {
      mkdirSync(join(dir, 'content/photos'), { recursive: true });
      writeFileSync(join(dir, 'event.config.ts'), 'export default {};\n');
      writeFileSync(join(dir, 'content/photos/garden.png'), Buffer.from(png(kb), 'latin1'));
      execFileSync('git', ['init', '-q', dir]);
      execFileSync('git', ['-C', dir, 'add', '-f', '.']);
      const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
      return { code: r.status, out: r.stdout + r.stderr };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const heavy = files(900);
  assert.equal(heavy.code, 0, heavy.out);
  assert.match(heavy.out, /Warning: This photo is over 200 KB: content\/photos\/garden\.png \(900 KB\)\. Shrink each one to about 150 KB/);
  assert.doesNotMatch(files(150).out, /over 200 KB/);
});

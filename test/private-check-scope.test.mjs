// Runs scripts/check-private.mjs in throwaway Git copies. These fail if a new file that isn't added to Git yet
// ships unchecked, if a photo's comment block slips past the hidden-details check, or if a meeting ID or a
// confirmation number written with its label is taken for a guest's phone number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

/** Makes a Git copy with `tracked` added to Git and `loose` left out of it, and runs the check there. */
function run(tracked, loose = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'private-scope-'));
  const put = (files) => {
    for (const [f, data] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), data);
    }
  };
  try {
    put(tracked);
    execFileSync('git', ['init', '-q', dir]);
    execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    put(loose);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const site = { 'event.config.ts': 'export default {};\n', '.gitignore': 'node_modules\nnotes-to-self.txt\n' };
// Put together here, so this file itself holds no number for the check to find.
const number = `(612) ${'734'}-2291`;

test('a page that isn\'t added to Git yet is checked too, and a file .gitignore leaves out isn\'t', () => {
  const r = run(site, { 'content/pages/new-page.md': `---\ntitle: New\n---\n\nCall ${number}.\n` });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /content\/pages\/new-page\.md, line 5, has what looks like a phone number/);
  assert.equal(run(site, { 'notes-to-self.txt': `Call ${number}.\n` }).code, 0);
});

test('a meeting ID or a confirmation number with its label passes, and a bare one is still caught with advice that fits', () => {
  const id = `912 ${'345'} 6789`;
  for (const line of [`Zoom meeting ID: ${id}`, `Meeting ID ${id}`, `Confirmation 8${'123456789'}`, `Your confirmation number is ${id}.`, `Booking code: ${id}`, `Passcode ${id}`]) {
    const r = run({ ...site, 'content/pages/watch.md': `${line}\n` });
    assert.equal(r.code, 0, `${line}\n${r.out}`);
  }
  const bare = run({ ...site, 'content/pages/watch.md': `Join at ${id}\n` });
  assert.equal(bare.code, 1);
  assert.match(bare.out, /has what looks like a phone number\. If it's a guest's, remove it\./);
  assert.match(bare.out, /like a meeting ID or a confirmation number, write what it is just before it, like Meeting ID: or Confirmation number, and the check lets it pass/);
  // An area code belongs to a phone number.
  assert.equal(run({ ...site, 'content/pages/watch.md': `Area code ${number}\n` }).code, 1);
});

/** A small JPEG holding only a comment segment, and a GIF with a comment block, as some apps save them. */
const jpeg = (extra) => Buffer.concat([Buffer.from([0xff, 0xd8]), extra, Buffer.from([0xff, 0xda, 0x00, 0x02, 0xff, 0xd9])]);
const comment = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x0a]), Buffer.from('a caption', 'latin1').subarray(0, 8)]);
const quantTable = Buffer.from([0xff, 0xdb, 0x00, 0x04, 0x00, 0x00]);
function gif({ withComment }) {
  // A 1 by 1 picture with a two-color table, its pixels, and an optional comment block before the end.
  const head = Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.from([1, 0, 1, 0, 0x80, 0, 0]), Buffer.from([0, 0, 0, 255, 255, 255])]);
  // The pixel data holds 0x21 0xfe on purpose, which a plain search would take for a comment.
  const picture = Buffer.from([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0x02, 0x02, 0x21, 0xfe, 0x00]);
  const note = withComment ? Buffer.concat([Buffer.from([0x21, 0xfe, 4]), Buffer.from('note', 'latin1'), Buffer.from([0])]) : Buffer.alloc(0);
  return Buffer.concat([head, picture, note, Buffer.from([0x3b])]);
}

test('a comment in a JPEG or a GIF counts as a hidden detail, and a photo without one passes', () => {
  const withNote = run({ ...site, 'content/photos/hall.jpg': jpeg(comment) });
  assert.equal(withNote.code, 1, withNote.out);
  assert.match(withNote.out, /content\/photos\/hall\.jpg holds hidden details from the phone, camera or editing app \(comments\)/);
  assert.equal(run({ ...site, 'content/photos/hall.jpg': jpeg(quantTable) }).code, 0);
  const gifNote = run({ ...site, 'content/photos/ribbon.gif': gif({ withComment: true }) });
  assert.equal(gifNote.code, 1, gifNote.out);
  assert.match(gifNote.out, /ribbon\.gif holds hidden details .*\(comments\)/);
  const plain = run({ ...site, 'content/photos/ribbon.gif': gif({ withComment: false }) });
  assert.equal(plain.code, 0, plain.out);
});

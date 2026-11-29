// A guest list saved as a PDF, a Word file or a zip can't be read by the privacy check, and a number a phone
// or word processor typed with dashes or no-break spaces still dials. These fail if either gets past the
// check, or if the check tells a host to show guests a made-up phone number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

function run(files) {
  const dir = mkdtempSync(join(tmpdir(), 'private-documents-'));
  try {
    for (const [f, text] of Object.entries({ 'event.config.ts': 'export default {};\n', ...files })) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    execFileSync('git', ['init', '-q', dir]);
    // -f, as GitHub's Upload files button does: it ignores .gitignore.
    execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a document or zip file anywhere but public/ stops the check, and Git ignores each kind', () => {
  for (const f of ['Guest List.pdf', 'content/guests.docx', 'old/list.doc', 'notes.pages', 'list.odt', 'invite.rtf', 'export.zip', 'backup.7z']) {
    const r = run({ [f]: '%PDF-1.7\0binary' });
    assert.equal(r.code, 1, f);
    assert.ok(r.out.includes(`${f} is a document or a zip file, which the privacy check can't read inside and the site never shows to guests. Delete it from the repository.`), r.out);
  }
  const ignored = readFileSync(fileURLToPath(new URL('../.gitignore', import.meta.url)), 'utf8').split(/\r?\n/);
  for (const ending of ['pdf', 'doc', 'docx', 'pages', 'odt', 'rtf', 'zip', '7z', 'rar']) assert.ok(ignored.includes(`*.${ending}`), ending);
});

test('a phone number typed with dashes or no-break spaces is caught, and its message suggests a website, not a made-up number', () => {
  // Built from parts, so this file holds no real-looking number for the check to find.
  for (const mark of ['–', '—', '‐', '‑', ' ', ' ']) {
    const r = run({ 'content/pages/travel.md': `Call 404${mark}867${mark}${'53'}09\n` });
    assert.equal(r.code, 1, JSON.stringify(mark));
    assert.match(r.out, /content\/pages\/travel\.md, line 1, has what looks like a phone number\. If it's a guest's, remove it\. If it's a place guests may call, like a hotel, link to the place's own website instead/);
    assert.doesNotMatch(r.out, /555-01xx/);
  }
  assert.equal(run({ 'content/pages/travel.md': 'Call 612–555–0123, or read pages 200–300.\n' }).code, 0);
});

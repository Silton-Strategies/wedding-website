// Runs scripts/check-private.mjs on files a host may save without meaning to put a guest list online: text
// saved as UTF-16, as Excel's "Unicode Text" does, Office and email files, files the check can't read, and a
// page that the host's own Git settings hide from Git but the build still publishes. These fail if any of
// them gives "Private check passed".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));
const site = { 'event.config.ts': 'export default {};\n' };

/**
 * Makes a Git copy with `tracked` added to Git and `loose` left out of it, and runs the check there. `gitconfig`
 * stands in for the host's own global Git settings.
 */
function run(tracked, { loose = {}, gitconfig } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'private-files-'));
  const put = (files) => {
    for (const [f, data] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), data);
    }
  };
  try {
    put({ ...site, ...tracked });
    execFileSync('git', ['init', '-q', dir]);
    execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    put(loose);
    const env = { ...process.env };
    if (gitconfig) {
      writeFileSync(join(dir, '.host-gitconfig'), gitconfig(dir));
      env.GIT_CONFIG_GLOBAL = join(dir, '.host-gitconfig');
    }
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Put together here, so this file itself holds no address or number for the check to find. Both can never
// reach anyone: .invalid is a top-level domain set aside never to exist, and no North American area code
// is ever an N11 service code like 311, yet the check catches both the way it catches a real guest's.
const at = '@';
const phone = `(311) ${'456'}-7890`;
const list = `name\temail\tphone\r\nAnn Lee\tann${at}guests.invalid\t${phone}\r\n`;
const utf16le = (text, bom = true) => Buffer.concat([bom ? Buffer.from([0xff, 0xfe]) : Buffer.alloc(0), Buffer.from(text, 'utf16le')]);
const utf16be = (text, bom = true) => Buffer.concat([bom ? Buffer.from([0xfe, 0xff]) : Buffer.alloc(0), Buffer.from(text, 'utf16le').swap16()]);

test('text saved as UTF-16, with or without the mark at its start, is read like any other text', () => {
  for (const [name, data] of [['guests.txt', utf16le(list)], ['notes/list.txt', utf16le(list, false)], ['big-endian.txt', utf16be(list)], ['no-mark.txt', utf16be(list, false)]]) {
    const r = run({ [name]: data });
    assert.equal(r.code, 1, `${name}\n${r.out}`);
    assert.ok(r.out.includes(`${name}, line 2, has an email address.`), r.out);
    assert.ok(r.out.includes(`${name}, line 2, has what looks like a phone number.`), r.out);
  }
  // A UTF-16 page with only made-up details passes.
  const fine = run({ 'content/pages/faq.md': utf16le(`---\ntitle: FAQ\n---\n\nWrite to hosts${at}example.com or call 555-0123.\n`) });
  assert.equal(fine.code, 0, fine.out);
});

test('a file the check can\'t read stops it, unless it is a picture, a font, a file in public/ or a computer\'s own folder settings', () => {
  const unreadable = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0, 1, 2, 0, 0, 7, 0, 0, 0]);
  for (const f of ['guests.dat', 'content/list.bin', 'src/data/export']) {
    const r = run({ [f]: unreadable });
    assert.equal(r.code, 1, f);
    assert.ok(r.out.includes(`${f} isn't plain text, a picture or a font, so the privacy check can't read it to see whether a guest's details are inside. Delete it from the repository.`), r.out);
  }
  for (const f of ['public/fonts/x.woff2', 'content/photos/.DS_Store', 'src/Thumbs.db', 'public/blob.bin']) {
    const r = run({ [f]: unreadable });
    assert.equal(r.code, 0, `${f}\n${r.out}`);
  }
  assert.equal(run({ 'content/photos/a.png': Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), unreadable]) }).code, 0);
});

test('a file named like a picture or a font is skipped only when it really is one, so a renamed guest list is stopped', () => {
  for (const [f, data] of [['guests.png', list], ['content/photos/list.jpg', list], ['notes/old.woff2', Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 1, 2])]]) {
    const r = run({ [f]: data });
    assert.equal(r.code, 1, f);
    assert.ok(r.out.includes(`${f} is named like a picture or a font, but it isn't one inside`), r.out);
    assert.equal(r.out.match(new RegExp(f.replace(/[./]/g, '\\$&'), 'g')).length, 1, `one message for ${f}\n${r.out}`);
  }
  const png = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(8)]);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic', 'latin1'), Buffer.alloc(8)]);
  const woff2 = Buffer.concat([Buffer.from('wOF2', 'latin1'), Buffer.alloc(8)]);
  // A photo saved with the wrong ending, like a PNG named .jpg, is still a picture.
  for (const [f, data] of [['logo.png', png], ['src/assets/photo.jpg', png], ['content/photos/hall.jpeg', jpeg], ['content/photos/IMG_1.heic', heic], ['src/fonts/serif.woff2', woff2]]) assert.equal(run({ [f]: data }).code, 0, f);
});

test('Office, OpenDocument and email files stop the check anywhere but public/, and Git ignores each kind', () => {
  for (const f of ['Guests.xlsb', 'lists/template.xltx', 'a.xlt', 'b.xltm', 'c.ots', 'd.fods']) {
    const r = run({ [f]: 'PK\0binary' });
    assert.equal(r.code, 1, f);
    assert.match(r.out, new RegExp(`${f.replace('.', '\\.')} looks like a spreadsheet`));
  }
  for (const f of ['seating.pptx', 'old.ppt', 'show.pps', 'talk.key', 'deck.odp', 'letter.docm', 'form.dotx']) {
    const r = run({ [f]: 'PK\0binary' });
    assert.equal(r.code, 1, f);
    assert.ok(r.out.includes(`${f} is a document or a zip file`), r.out);
  }
  for (const f of ['reply.msg', 'mail/rsvp.eml', 'contacts.vcf', 'inbox.mbox']) {
    const r = run({ [f]: 'From: someone\n' });
    assert.equal(r.code, 1, f);
    assert.ok(r.out.includes(`${f} is a saved email or contact card`), r.out);
  }
  const ignored = readFileSync(fileURLToPath(new URL('../.gitignore', import.meta.url)), 'utf8').split(/\r?\n/);
  for (const ending of ['xlsb', 'xlt', 'xltx', 'xltm', 'ots', 'fods', 'ppt', 'pptx', 'pps', 'key', 'msg', 'eml', 'vcf']) assert.ok(ignored.includes(`*.${ending}`), ending);
});

test('a page hidden from Git by the host\'s own settings is still checked, because the build still publishes it', () => {
  const page = { 'content/pages/party-draft.md': `---\ntitle: Party\n---\n\nCall ${phone}.\n` };
  const hidden = (dir) => {
    writeFileSync(join(dir, '.host-ignore'), '*-draft.md\n');
    return `[core]\n\texcludesFile = ${join(dir, '.host-ignore').replace(/\\/g, '/')}\n[status]\n\tshowUntrackedFiles = no\n`;
  };
  const r = run({}, { loose: page, gitconfig: hidden });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /content\/pages\/party-draft\.md, line 5, has what looks like a phone number/);
  // A spreadsheet that only Git's ignore lists keep out of the repository is named with the way to move it.
  const sheet = run({ '.gitignore': '*.csv\n' }, { loose: { 'content/guests.csv': 'name\nA\n' } });
  assert.equal(sheet.code, 1, sheet.out);
  assert.ok(sheet.out.includes('content/guests.csv looks like a spreadsheet, and the repository should never hold one. Move it out of the content/ folder, which the site is built from, then import'), sheet.out);
});

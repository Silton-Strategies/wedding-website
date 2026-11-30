// Runs scripts/check-private.mjs in throwaway Git copies. These fail if a phone number written with a math
// minus sign or a middle dot, an email in a mailto: link with %40 for its @, an address at a domain written
// in another language's letters, or a copy of the database's rows alone could reach the repository unnoticed,
// or if the check could say it passed when Git couldn't list the files it should read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

function run(files, { env } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'check-private-gaps-'));
  try {
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    execFileSync('git', ['init', '-q', dir]);
    execFileSync('git', ['-C', dir, 'add', '-f', '.']);
    const r = spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8', env: env ?? process.env });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const site = { 'event.config.ts': 'export default {};\n', 'content/pages/faq.md': 'Write to us at hosts@example.com or call 555-0123.\n' };
// Built from parts, so this file holds no real-looking number or address for the check to find.
const digits = ['404', '872', '3311'];
const at = '@';

test('a phone number with a math minus sign or a middle dot between its parts is caught', () => {
  for (const mark of ['−', '·', ' · ']) {
    const r = run({ ...site, 'content/pages/contact.md': `Call ${digits.join(mark)}\n` });
    assert.equal(r.code, 1, JSON.stringify(mark));
    assert.match(r.out, /content\/pages\/contact\.md, line 1, has what looks like a phone number/);
  }
  // The examples still pass, and a middle dot between a date and a time is no phone number.
  assert.equal(run({ ...site, 'content/pages/contact.md': 'Call 555−0123. Saturday · 10:00 · May 15, 2027\n' }).code, 0);
});

test('an email in a mailto: link with %40, or at a domain in another language\'s letters, is caught', () => {
  for (const line of [`[Write to us](mailto:pat.real%${'40'}mailbox.invalid)`, `Write to pat${at}münchen.de`, `Write to pat${at}xn--mnchen-3ya.de`, `Write to pat${at}пример.рф`]) {
    const r = run({ ...site, 'content/pages/contact.md': `${line}\n` });
    assert.equal(r.code, 1, line);
    assert.match(r.out, /content\/pages\/contact\.md, line 1, has an email address/);
  }
  assert.equal(run({ ...site, 'content/pages/contact.md': '[Write to us](mailto:hosts%40example.com). Tickets cost 40%.\n' }).code, 0);
});

test('a copy of the database\'s rows alone, or a row holding the signing key, stops the check', () => {
  const rows = 'INSERT INTO "households" VALUES(\'H1\',\'The Lakeside family\');\n';
  const key = `key,value\nsigning_key,${'k'.repeat(43)}\n`;
  for (const [f, text] of [['notes/backup.txt', rows], ['notes/settings.txt', key], ['notes/settings2.txt', `INSERT INTO settings VALUES('signing_key','${'k'.repeat(43)}');\n`]]) {
    const r = run({ ...site, [f]: text });
    assert.equal(r.code, 1, f);
    assert.ok(r.out.includes(`${f} is a copy of a database`), `${f}\n${r.out}`);
    assert.doesNotMatch(r.out, /Lakeside family|kkkkkkkk/);
  }
  // The site's own code reads and writes the key, which passes.
  assert.equal(run({ ...site, 'src/lib/key.ts': 'await db.prepare(q).bind(\'signing_key\', randomToken(32)).run();\n' }).code, 0);
});

test('with no Git to list the files, the check says it checked only the site\'s own folders', () => {
  const r = run(site, { env: { ...process.env, PATH: '' } });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Git couldn't list this folder's files/);
  assert.match(r.out, /only content\/, src\/, public\/ and event\.config\.ts were checked/);
  assert.match(r.out, /passed for the folders above only/);
  const ok = run(site);
  assert.doesNotMatch(ok.out, /Git couldn't list/);
});

// The local test copies the site's folders into the system's temporary folder, where a run stopped partway can
// leave them, so it must leave out every kind of file the privacy check stops on.
test('the local test leaves out the same kinds of files the privacy check stops on', async () => {
  const { personalFile, SPREADSHEET, DOCUMENT, MAIL, DATABASE } = await import('../scripts/private-files.mjs');
  for (const f of ['content/guests.7z', 'content/list.tar', 'content/list.tar.gz', 'src/plan.odt', 'content/deck.key', 'content/deck.pptx', 'content/guests.xlsx', 'content/card.vcf', 'content/backup.sqlite3']) assert.ok(personalFile(f), f);
  assert.ok(!personalFile('content/pages/faq.md') && !personalFile('content/photos/hero.jpg'));
  const dev = readFileSync(new URL('../scripts/check-dev.mjs', import.meta.url), 'utf8');
  const privacy = readFileSync(new URL('../scripts/check-private.mjs', import.meta.url), 'utf8');
  assert.match(dev, /import \{ personalFile \} from '\.\/private-files\.mjs'/);
  assert.match(privacy, /from '\.\/private-files\.mjs'/);
  // Neither script keeps a list of its own beside the shared one.
  for (const kind of [SPREADSHEET, DOCUMENT, MAIL, DATABASE]) assert.ok(!dev.includes(kind.source) && !privacy.includes(kind.source), kind.source);
});

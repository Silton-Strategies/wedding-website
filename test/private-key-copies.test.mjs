// What wrangler d1 execute prints for the settings table holds the key that signs every admin and guest
// sign-in, and a host may save that output, or an export's rows, into a file in the repository. These fail
// if any of the ways Wrangler prints the key, or an export's rows written with an indent, could reach the
// repository past the privacy check, or if the site's own code that reads and writes the key were stopped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/check-private.mjs', import.meta.url));

function run(files) {
  const dir = mkdtempSync(join(tmpdir(), 'check-private-key-'));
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
// Made fresh for each run, the way the site makes its own (src/lib/auth.ts), so no key is written in this file.
const key = randomBytes(32).toString('base64url');

test('the signing key in each form Wrangler prints it stops the check', () => {
  const forms = {
    'pretty JSON': JSON.stringify([{ results: [{ key: 'schema_version', value: '9' }, { key: 'signing_key', value: key }], success: true }], null, 2),
    'one-line JSON': JSON.stringify([{ results: [{ key: 'signing_key', value: key }] }]),
    'a table drawn with lines': `┌─────────────┬─────────────────────────────────────────────┐\n│ key         │ value                                       │\n├─────────────┼─────────────────────────────────────────────┤\n│ signing_key │ ${key} │\n└─────────────┴─────────────────────────────────────────────┘`,
    'key: value': `signing_key: ${key}`,
    'key = value': `signing_key = ${key}`,
  };
  for (const [form, text] of Object.entries(forms)) {
    const r = run({ ...site, 'notes/settings.txt': `${text}\n` });
    assert.equal(r.code, 1, `${form}\n${r.out}`);
    assert.ok(r.out.includes('notes/settings.txt is a copy of a database'), `${form}\n${r.out}`);
    assert.ok(!r.out.includes(key), `${form}: the key itself is never printed`);
  }
});

test('an export\'s rows written with an indent stop the check', () => {
  const r = run({ ...site, 'notes/backup.sql': '  INSERT INTO "households" VALUES(\'H1\',\'The Lakeside family\');\n\tINSERT OR REPLACE INTO "people" VALUES(\'P1\',\'H1\',\'Riley\');\n' });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /notes\/backup\.sql is a copy of a database/);
  assert.doesNotMatch(r.out, /Lakeside family/);
});

test('the site\'s own code that reads and writes the key and its rows passes', () => {
  const code = [
    "await db().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')",
    "  .bind('signing_key', randomToken(32)).run();",
    'const sql = `',
    '    INSERT INTO attempts (bucket, day, count) SELECT b, s, 1 FROM t',
    '    INSERT INTO households (id, name) VALUES (?, ?)',
    '`;',
    "const raw = await storedKey('signing_key');",
    "const headerForTheSigningKeyCookie = 'session';",
  ].join('\n');
  const r = run({ ...site, 'src/lib/key.ts': `${code}\n` });
  assert.equal(r.code, 0, r.out);
});

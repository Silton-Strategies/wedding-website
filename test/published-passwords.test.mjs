// Guards for the passwords the kit prints. Anyone can read the kit's guides and tests, and every site
// made with the kit has the same front door, so a stranger who finds one can try the passwords the kit
// shows. A host who copies one as it is would then have a door anyone can open. These fail if the docs
// or the tests print a password that a real site would take, so a new example has to be added to
// GUIDE_PASSWORDS in src/lib/env.ts, or the test has to make its password at run time
// (support/passwords.mjs).
//
// The docs and .dev.vars.example are checked only in the kit itself. In a family's copy those files are
// theirs to delete or rewrite, and a note of their own may well name their real password, which must not
// stop their publish or turn up in a build log, and which must never go on the kit's list, since every
// password on it is refused at the door. So no message here prints a password, only where it was found.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './support/d1.mjs';
import { KIT_ONLY } from './support/sample-shape.mjs';

const { guestPassword, adminPassword, GUIDE_PASSWORDS } = await import('../src/lib/env.ts');

const root = fileURLToPath(new URL('..', import.meta.url));
const skip = new Set(['node_modules', 'dist', 'static-preview', '.git', '.astro', '.wrangler', 'test']);

/** Every file under the site's folder whose name passes the filter, leaving out built and installed files. */
function files(dir, keep) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return skip.has(e.name) ? [] : files(join(dir, e.name), keep);
    return keep(e.name) ? [join(dir, e.name)] : [];
  });
}

/**
 * The passwords a doc offers as examples. A doc shows one in backticks right after the word
 * "password", as in password `maple river lantern`, or after "like" or "such as" in a line about
 * passwords, as in like `maple river lantern` or `blue kite orchard sunday`. After "like", only a run
 * of plain words counts, since the same lines also show commands and addresses that way.
 */
function docExamples(text) {
  const found = [];
  for (const [i, line] of text.split('\n').entries()) {
    if (!/password/i.test(line)) continue;
    const chain = '((?:`[^`]+`(?:,\\s*|\\s+(?:or|and)\\s+)?)+)';
    for (const [, run] of line.matchAll(new RegExp(`\\bpasswords?\\s+${chain}`, 'gi')))
      for (const [, pw] of run.matchAll(/`([^`]+)`/g)) if (/^[\p{L}' -]+$/u.test(pw)) found.push({ pw, line: i + 1 });
    for (const [, run] of line.matchAll(new RegExp(`\\b(?:like|such as|for example|e\\.g\\.,?)\\s+${chain}`, 'gi')))
      for (const [, pw] of run.matchAll(/`([^`]+)`/g))
        if (/^\p{Ll}+(?: \p{Ll}+)+$/u.test(pw) && !/^(?:npm|npx|git|node|wrangler|cd)\b/.test(pw)) found.push({ pw, line: i + 1 });
  }
  return found;
}

/** The passwords a test file sets for the site from a written-out value. */
function testPasswords(text) {
  const line = (index) => text.slice(0, index).split('\n').length;
  const found = [];
  for (const m of text.matchAll(/\b(GUEST|ADMIN)_PASSWORD\s*[:=]\s*'([^']+)'/g)) found.push({ pw: m[2], line: line(m.index) });
  for (const m of text.matchAll(/^const (?:GUEST|ADMIN|OLD|NEW)\w*\s*=\s*'([^']+)'/gm)) found.push({ pw: m[1], line: line(m.index) });
  return found;
}

const opens = (pw) => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: pw, ADMIN_PASSWORD: pw };
  return { guest: guestPassword() !== undefined, admin: adminPassword() !== undefined };
};

test('every example password the kit\'s docs print is treated as not set, so a host who copies one gets a closed door', { skip: KIT_ONLY }, () => {
  const all = files(root, (name) => /\.(md|mdx|txt)$/i.test(name)).flatMap((f) => docExamples(readFileSync(f, 'utf8')).map((x) => ({ file: relative(root, f), ...x })));
  assert.ok(all.length > 0, 'the docs show the demo passwords at least, so finding none means this check stopped reading them');
  for (const { file, line, pw } of all)
    assert.ok(Object.values(opens(pw)).every((open) => !open), `Line ${line} of ${file} shows an example password that a real site would take. If it's an example made up for the kit's docs, add it to GUIDE_PASSWORDS in src/lib/env.ts. A real password never goes there, since the site refuses every password on that list.`);
});

test('the sample passwords in .dev.vars.example are treated as not set', { skip: KIT_ONLY }, () => {
  const sample = readFileSync(join(root, '.dev.vars.example'), 'utf8');
  const found = [...sample.matchAll(/^(\w*PASSWORD)="([^"]*)"/gm)];
  assert.ok(found.length >= 2, '.dev.vars.example shows a sample GUEST_PASSWORD and ADMIN_PASSWORD');
  for (const [, name, pw] of found) assert.ok(Object.values(opens(pw)).every((open) => !open), `The sample ${name} in .dev.vars.example would open a real site. It must be one of EXAMPLE_PASSWORDS in src/lib/env.ts.`);
});

test('no test prints a password that a real site would take', () => {
  const tests = files(fileURLToPath(new URL('.', import.meta.url)), (name) => name.endsWith('.mjs'));
  for (const f of tests)
    for (const { pw, line } of testPasswords(readFileSync(f, 'utf8')))
      assert.ok(Object.values(opens(pw)).every((open) => !open), `Line ${line} of ${relative(root, f)} sets a password that a real site would take. Use one from support/passwords.mjs instead.`);
});

test('the guides’ examples stay refused however a phone types them', () => {
  for (const [i, pw] of GUIDE_PASSWORDS.entries()) {
    const typed = { 'in capitals': pw.toUpperCase(), 'with no spaces': pw.replaceAll(' ', ''), 'capitalized, with spaces around it': ` ${pw[0].toUpperCase()}${pw.slice(1)} ` };
    for (const [how, value] of Object.entries(typed)) assert.ok(Object.values(opens(value)).every((open) => !open), `GUIDE_PASSWORDS[${i}] typed ${how} opens the site`);
  }
  // A password of the host's own that only shares words with an example is kept.
  assert.deepEqual(opens(`${GUIDE_PASSWORDS[0]} again`), { guest: true, admin: true });
});

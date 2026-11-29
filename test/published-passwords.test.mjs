// Guards for the passwords the kit prints. Anyone can read the kit's guides and tests, and every site
// made with the kit has the same front door, so a stranger who finds one can try the passwords the kit
// shows. A host who copies one as it is would then have a door anyone can open. These fail if the docs
// or the tests print a password that a real site would take, so a new example has to be added to
// GUIDE_PASSWORDS in src/lib/env.ts, or the test has to make its password at run time
// (support/passwords.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeD1 } from './support/d1.mjs';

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
  for (const line of text.split('\n')) {
    if (!/password/i.test(line)) continue;
    const chain = '((?:`[^`]+`(?:,\\s*|\\s+(?:or|and)\\s+)?)+)';
    for (const [, run] of line.matchAll(new RegExp(`\\bpasswords?\\s+${chain}`, 'gi')))
      for (const [, pw] of run.matchAll(/`([^`]+)`/g)) if (/^[\p{L}' -]+$/u.test(pw)) found.push(pw);
    for (const [, run] of line.matchAll(new RegExp(`\\b(?:like|such as|for example|e\\.g\\.,?)\\s+${chain}`, 'gi')))
      for (const [, pw] of run.matchAll(/`([^`]+)`/g))
        if (/^\p{Ll}+(?: \p{Ll}+)+$/u.test(pw) && !/^(?:npm|npx|git|node|wrangler|cd)\b/.test(pw)) found.push(pw);
  }
  return found;
}

/** The passwords a test file sets for the site from a written-out value. */
function testPasswords(text) {
  const found = [];
  for (const [, , pw] of text.matchAll(/\b(GUEST|ADMIN)_PASSWORD\s*[:=]\s*'([^']+)'/g)) found.push(pw);
  for (const [, pw] of text.matchAll(/^const (?:GUEST|ADMIN|OLD|NEW)\w*\s*=\s*'([^']+)'/gm)) found.push(pw);
  return found;
}

const opens = (pw) => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: pw, ADMIN_PASSWORD: pw };
  return { guest: guestPassword() !== undefined, admin: adminPassword() !== undefined };
};

const docs = files(root, (name) => /\.(md|mdx|txt)$/i.test(name)).map((f) => ({ file: relative(root, f), found: docExamples(readFileSync(f, 'utf8')) }));

test('every example password the docs print is treated as not set, so a host who copies one gets a closed door', () => {
  const all = docs.flatMap(({ file, found }) => found.map((pw) => ({ file, pw })));
  assert.ok(all.length > 0, 'the docs show the demo passwords at least, so finding none means this check stopped reading them');
  for (const { file, pw } of all) assert.deepEqual(opens(pw), { guest: false, admin: false }, `${file} shows "${pw}" as an example password. Add it to GUIDE_PASSWORDS in src/lib/env.ts.`);
});

test('the sample passwords in .dev.vars.example are treated as not set', () => {
  const sample = readFileSync(join(root, '.dev.vars.example'), 'utf8');
  const found = [...sample.matchAll(/^\w*PASSWORD="([^"]*)"/gm)].map(([, pw]) => pw);
  assert.ok(found.length >= 2);
  for (const pw of found) assert.deepEqual(opens(pw), { guest: false, admin: false }, pw);
});

test('no test prints a password that a real site would take', () => {
  const tests = files(fileURLToPath(new URL('.', import.meta.url)), (name) => name.endsWith('.mjs'));
  for (const f of tests)
    for (const pw of testPasswords(readFileSync(f, 'utf8')))
      assert.deepEqual(opens(pw), { guest: false, admin: false }, `${relative(root, f)} sets the password "${pw}". Use one from support/passwords.mjs instead.`);
});

test('the guides’ examples stay refused however a phone types them', () => {
  for (const pw of GUIDE_PASSWORDS) {
    for (const typed of [pw.toUpperCase(), pw.replaceAll(' ', ''), ` ${pw[0].toUpperCase()}${pw.slice(1)} `]) {
      assert.deepEqual(opens(typed), { guest: false, admin: false }, typed);
    }
  }
  // A password of the host's own that only shares words with an example is kept.
  assert.deepEqual(opens(`${GUIDE_PASSWORDS[0]} again`), { guest: true, admin: true });
});

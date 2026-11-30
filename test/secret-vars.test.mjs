// The site reads its passwords and livestream link from what Cloudflare hands the Worker, where a value written
// under "vars" in wrangler.jsonc works the same as a Secret. These fail if one written there could pass the
// checks, which would put the admin password in the repository and in Cloudflare's build logs as plain text.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { siteRoot, cleanEnv } from './support/site-copy.mjs';
import { GUEST, ADMIN } from './support/passwords.mjs';

const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
let home;
before(() => {
  home = mkdtempSync(join(tmpdir(), 'secret-vars-'));
});
after(() => rmSync(home, { recursive: true, force: true }));

function check(vars, more = {}) {
  const file = join(home, 'wrangler.jsonc');
  writeFileSync(file, JSON.stringify({ name: 'spring-party', d1_databases: [{ binding: 'DB', database_name: 'spring-party', database_id: ID }], vars: { DEMO_MODE: 'false', ...vars }, ...more }));
  return spawnSync(process.execPath, [join(siteRoot, 'scripts/check-config.mjs'), '--test-without-sample-check', '--config', file], { cwd: siteRoot, encoding: 'utf8', env: cleanEnv() });
}

test('a password or livestream setting written under "vars" stops the check, and says to make it a Secret', () => {
  const r = check({ GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN, LIVESTREAM_LINK: 'https://example.com/stream' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  const said = r.stderr.slice(r.stderr.indexOf('to fix:'));
  assert.match(said, /"vars" holds GUEST_PASSWORD, ADMIN_PASSWORD and LIVESTREAM_LINK\. Everything in wrangler\.jsonc is in your code on GitHub/);
  assert.match(said, /Delete those lines from wrangler\.jsonc, and ask your assistant to take them out of your Git history too/);
  assert.match(said, /add each one as a Secret: in the Cloudflare dashboard, open Workers & Pages, then your Worker, then Settings, Variables and Secrets \(START-HERE\.md, step 9\)\. Pick a new password/);
  // The values themselves are never printed.
  assert.ok(!(r.stdout + r.stderr).includes(GUEST) && !(r.stdout + r.stderr).includes(ADMIN));
});

test('the livestream note alone, or one under a staging environment, stops it too', () => {
  const note = check({ LIVESTREAM_NOTE: 'Meeting ID 000' });
  assert.equal(note.status, 1, note.stdout + note.stderr);
  assert.match(note.stderr, /"vars" holds LIVESTREAM_NOTE\. .*Delete that line .*add it as a Secret/s);
  assert.doesNotMatch(note.stderr, /Pick a new password/);
  const staged = check({}, { env: { staging: { vars: { ADMIN_PASSWORD: ADMIN } } } });
  assert.equal(staged.status, 1, staged.stdout + staged.stderr);
  assert.match(staged.stderr, /"vars" under "env", "staging" holds ADMIN_PASSWORD/);
});

test('DEMO_MODE and other plain settings under "vars" are fine', () => {
  const r = check({});
  assert.doesNotMatch(r.stdout + r.stderr, /"vars"( under "env", "[^"]+")? holds/);
});

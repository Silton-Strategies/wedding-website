// An assistant may rename wrangler.jsonc to wrangler.json, which Wrangler reads too. These fail if a missing
// file were reported as a typing mistake, which sends the hosts looking for a quote mark that isn't missing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copySite, cleanEnv } from './support/site-copy.mjs';

let home;
before(() => (home = mkdtempSync(join(tmpdir(), 'wrangler-missing-'))));
after(() => rmSync(home, { recursive: true, force: true }));

test('a missing wrangler.jsonc is called missing, and a renamed one is named', () => {
  const dir = copySite(join(home, 'site'));
  renameSync(join(dir, 'wrangler.jsonc'), join(dir, 'wrangler.json'));
  const check = () => spawnSync(process.execPath, [join(dir, 'scripts/check-config.mjs'), '--test-without-sample-check'], { cwd: dir, encoding: 'utf8', env: cleanEnv() });
  const renamed = check();
  assert.equal(renamed.status, 1, renamed.stdout + renamed.stderr);
  assert.match(renamed.stderr, /wrangler\.jsonc is missing\. It tells Cloudflare the site's name and which database holds its guest list\. There is a wrangler\.json next to where it should be\. Rename it back to wrangler\.jsonc\./);
  assert.doesNotMatch(renamed.stderr, /missing quote|ENOENT/);
  rmSync(join(dir, 'wrangler.json'));
  const gone = check();
  assert.match(gone.stderr, /wrangler\.jsonc is missing\..*Put it back as the kit has it/);
});

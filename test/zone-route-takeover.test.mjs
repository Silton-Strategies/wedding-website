// A zone route in wrangler.jsonc, like example.com/*, takes the whole domain on the next deploy, with nobody
// asked, and every visitor to the family's own website there gets the event's sign-in page instead. These
// fail if such a route could deploy, or if a route on an address of the site's own were stopped.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanEnv } from './support/site-copy.mjs';

const script = fileURLToPath(new URL('../scripts/check-config.mjs', import.meta.url));
const ID = '0123abcd-4567-89ab-cdef-0123456789ab';
let home;
before(() => (home = mkdtempSync(join(tmpdir(), 'zone-route-'))));
after(() => rmSync(home, { recursive: true, force: true }));

function cloudflare(more) {
  const name = 'spring-celebration';
  const file = join(home, `w-${Math.random().toString(36).slice(2)}.jsonc`);
  writeFileSync(file, JSON.stringify({ name, d1_databases: [{ binding: 'DB', database_name: name, database_id: ID }], vars: { DEMO_MODE: 'false' }, ...more }));
  const child = spawn(process.execPath, [script, '--config', file, '--test-without-sample-check'], { cwd: home, env: { ...cleanEnv(), WORKERS_CI: '1', WORKERS_CI_BRANCH: 'live', WRANGLER_CI_OVERRIDE_NAME: name, REPO_PRIVATE_CONFIRMED: '1' } });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  return new Promise((done) => child.on('close', (code) => done({ code, out })));
}

test('a zone route over a whole domain, its www address or every subdomain stops the deploy', async () => {
  for (const routes of [
    [{ pattern: 'example.com/*', zone_name: 'example.com' }],
    [{ pattern: 'www.example.com/*', zone_name: 'example.com' }],
    [{ pattern: '*example.com/*', zone_name: 'example.com' }],
    [{ pattern: '*.example.com/*', zone_id: 'abc' }],
    ['example.com/*'],
    // A whole domain under a country's own ending for companies and families, with no zone_name to compare.
    ['example.co.uk/*'],
    [{ pattern: 'www.example.com.au/*', zone_id: 'abc' }],
    ['example.co.il/*'],
  ]) {
    const r = await cloudflare({ routes });
    assert.equal(r.code, 1, `${JSON.stringify(routes)}\n${r.out}`);
    assert.match(r.out, /cover(s)? a whole domain, its www address or every address that ends the same way\. The next deploy would send every visitor to the website already there/);
  }
  assert.equal((await cloudflare({ route: 'example.com/*' })).code, 1);
});

test('a zone route on an address of the site\'s own still deploys', async () => {
  for (const routes of [[{ pattern: 'event.example.com/*', zone_name: 'example.com' }], [{ pattern: 'event.example.co.uk/*', zone_id: 'abc' }], ['party.example.org/*'], ['party.example.com.au/*']]) {
    const r = await cloudflare({ routes });
    assert.equal(r.code, 0, `${JSON.stringify(routes)}\n${r.out}`);
  }
});

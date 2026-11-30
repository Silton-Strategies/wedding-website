// npm run smoke signs in with the hosts' passwords and saves a made-up reply, then cleans up through a test
// API that answers only on their own computer. These fail if it could still send anything to a live site, where
// it would count against the wrong-password caps and leave its reply on the Replies page, or if the site on
// the computer's own IPv6 address were turned away.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { cleanEnv, siteRoot } from './support/site-copy.mjs';
import { fakeD1 } from './support/d1.mjs';
import { GUEST, ADMIN } from './support/passwords.mjs';

const script = fileURLToPath(new URL('../scripts/smoke.mjs', import.meta.url));
// Any request the script made would end it here, with this word, before it reached the network.
const noFetch = `data:text/javascript,globalThis.fetch=()=>{console.log('SENT');process.exit(3)}`;

const smoke = (BASE) => spawnSync(process.execPath, ['--import', noFetch, script], {
  cwd: siteRoot,
  encoding: 'utf8',
  env: cleanEnv({ BASE, GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN }),
});

test('npm run smoke refuses a live site before it sends anything', () => {
  for (const BASE of ['https://spring-celebration.example.workers.dev', 'https://event.example.com/', 'localhost:8787', 'http://localhost.example.com:8787']) {
    const r = smoke(BASE);
    assert.equal(r.status, 1, `${BASE}\n${r.stdout}${r.stderr}`);
    assert.doesNotMatch(r.stdout, /SENT/, BASE);
    assert.match(r.stderr, /npm run smoke checks only the site running on your own computer, like BASE=http:\/\/localhost:8787/);
    assert.match(r.stderr, /Nothing was sent\./);
  }
  // The site on the computer itself goes on to its first request.
  for (const BASE of ['http://localhost:8787', 'http://127.0.0.1:8787/', 'http://[::1]:8787']) {
    const r = smoke(BASE);
    assert.equal(r.status, 3, `${BASE}\n${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /SENT/);
  }
});

test('the test API answers on every address the computer itself uses, and nowhere else', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  const { ensureSchema } = await import('../src/lib/db.ts');
  await ensureSchema();
  const { GET } = await import('../src/pages/admin/api/[...path].ts');
  const status = async (origin) => (await GET({ params: { path: 'summary' }, url: new URL(`${origin}/admin/api/summary`) })).status;
  for (const origin of ['http://localhost:8787', 'http://127.0.0.1:8787', 'http://[::1]:8787']) assert.equal(await status(origin), 200, origin);
  for (const origin of ['https://spring-celebration.example.workers.dev', 'https://event.example.com']) assert.equal(await status(origin), 404, origin);
});

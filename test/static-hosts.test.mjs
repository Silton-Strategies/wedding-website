// Cloudflare Pages, Netlify and Vercel publish the whole build folder as plain files, and the Worker's own
// files in dist/server hold every page, the event's details and the photos. These fail if a build on one of
// them could go on, which would put the private site where anyone could read it without a password.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { siteRoot, cleanEnv } from './support/site-copy.mjs';

const check = (env) => spawnSync(process.execPath, [join(siteRoot, 'scripts/check-config.mjs'), '--test-without-sample-check'], { cwd: siteRoot, encoding: 'utf8', env: cleanEnv(env) });

test('a build on Cloudflare Pages stops and says to use a Worker instead', () => {
  const r = check({ CF_PAGES: '1', CF_PAGES_BRANCH: 'main' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /Nothing was built, because this build runs on Cloudflare Pages/);
  assert.match(r.stderr, /anyone could open them without a password/);
  assert.match(r.stderr, /Use Workers, never Pages\. In the Cloudflare dashboard, open Workers & Pages, delete this Pages project, then connect your repository as a Worker, as START-HERE\.md, step 8A-2 says\./);
});

test('a build on Netlify or Vercel stops too', () => {
  for (const [env, host] of [[{ NETLIFY: 'true' }, 'Netlify'], [{ VERCEL: '1' }, 'Vercel']]) {
    const r = check(env);
    assert.equal(r.status, 1, `${host}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, new RegExp(`this build runs on ${host}\\..*Delete the site on ${host}, then publish it as a Cloudflare Worker`, 's'));
  }
});

test('a build anywhere else goes on past this check', () => {
  const r = check({ CF_PAGES: '0' });
  assert.doesNotMatch(r.stdout + r.stderr, /Nothing was built, because this build runs on/);
});

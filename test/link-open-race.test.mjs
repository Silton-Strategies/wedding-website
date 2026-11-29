// Guards the "Personal link opened" time on the admin Replies page. The hosts may make a household a new
// link at the very moment someone opens the old one. The new link starts as not opened, so the old link
// must not mark it opened, or the hosts would think the household had the new link when it doesn't.
// Fails if opening a link stops checking that the link is still the household's current one.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdClock } from './support/clock.mjs';
import { fakeD1 } from './support/d1.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const { sha256 } = await import('../src/lib/auth.ts');
const page = (await import('../src/pages/invitation/[code].astro')).default;

holdClock();
const container = await experimental_AstroContainer.create();

async function open(code) {
  return container.renderToResponse(page, {
    request: new Request('https://x.test/invitation/open/', {
      method: 'POST', body: new URLSearchParams({ code }),
      headers: { 'cf-connecting-ip': '192.0.2.1', 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': 'same-origin' },
    }),
    locals: { session: null, returnTo: '/' },
    params: { code: 'open' },
  });
}

async function site(code) {
  const DB = fakeD1();
  // Throwaway passwords made up for this test.
  globalThis.testEnv = { DB, DEMO_MODE: 'false', GUEST_PASSWORD: 'paper lantern garden', ADMIN_PASSWORD: 'throwaway-admin-password-one' };
  await ensureSchema();
  DB.sqlite.prepare("INSERT INTO households (id, name, code_hash, status) VALUES ('H1', 'The Example family', ?, 'invited')").run(await sha256(`link:${code}`));
  return DB;
}
const openedAt = (DB) => DB.sqlite.prepare("SELECT opened_at FROM households WHERE id = 'H1'").get().opened_at;

test('opening a link marks the household opened', async () => {
  const DB = await site('old-link-code-for-the-test');
  await open('old-link-code-for-the-test');
  assert.ok(openedAt(DB));
});

test('an old link opened just as the hosts make a new one leaves the new link marked not opened', async () => {
  const DB = await site('old-link-code-for-the-test');
  const prepare = DB.prepare.bind(DB);
  // The hosts' new link lands between the page's lookup of the old code and its "opened" step, the way
  // admin.ts newLink writes it: a new code and no opened time.
  DB.prepare = (sql) => {
    if (/SET opened_at = datetime\('now'\)/.test(sql)) {
      DB.sqlite.prepare("UPDATE households SET code_hash = 'new-link-hash', opened_at = NULL WHERE id = 'H1'").run();
      DB.prepare = prepare;
    }
    return prepare(sql);
  };
  await open('old-link-code-for-the-test');
  DB.prepare = prepare;
  assert.equal(openedAt(DB), null);
});

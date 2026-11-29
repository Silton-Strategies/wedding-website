// Guards for a household whose id an import changes: its sign-in follows its link to the new id, so a
// household with its reply open isn't signed out, while a household whose link was replaced or removed
// is still signed out, and a sign-in never moves to a household holding another link. Each one fails if
// the problem it guards against comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { ADMIN, GUEST } from './support/passwords.mjs';

const { ensureSchema, db } = await import('../src/lib/db.ts');
const auth = await import('../src/lib/auth.ts');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST, ADMIN_PASSWORD: ADMIN };
  await ensureSchema();
}

/** A browser's cookies as the site's pages see them. */
function jar() {
  const kept = new Map();
  return {
    kept,
    get: (name) => (kept.has(name) ? { value: kept.get(name).value } : undefined),
    set: (name, value, options) => { kept.set(name, { value, options }); },
    delete: (name) => { kept.delete(name); },
  };
}
const url = new URL('https://x.test/rsvp/');

/** A household with a personal link, and a browser signed in with it. */
async function signedInHousehold(id, code) {
  const hash = await auth.sha256(`link:${code}`);
  await db().prepare("INSERT INTO households (id, name, code_hash, status) VALUES (?, ?, ?, 'invited')").bind(id, `Household ${id}`, hash).run();
  const cookies = jar();
  await auth.startSession(cookies, url, 'household', id, hash);
  return cookies;
}

/** Moves a household's row, link included, to a new id, as an import does when the sheet changes the id. */
async function renameHousehold(from, to) {
  await db().prepare("UPDATE households SET id = ? WHERE id = ?").bind(to, from).run();
}

test('a household whose id an import changed stays signed in, under its new id', async () => {
  await site();
  const cookies = await signedInHousehold('h-rivera', 'made-up-code-rivera-0001');
  const before = cookies.get('__Host-site').value;
  await renameHousehold('h-rivera', 'rivera-family');
  const s = await auth.readSession(cookies, url);
  assert.equal(s?.r, 'household');
  assert.equal(s.h, 'rivera-family');
  // The browser is handed a cookie with the new id that ends when the old one did, and it reads back as is.
  const after = cookies.kept.get('__Host-site');
  assert.notEqual(after.value, before);
  assert.equal(after.options.httpOnly, true);
  assert.equal(after.options.secure, true);
  assert.equal(after.options.expires.getTime(), s.exp + 2 * 86400_000);
  const again = await auth.readSession(cookies, url);
  assert.deepEqual(again, s);
});

test('two households that swap ids each keep their own sign-in', async () => {
  await site();
  const a = await signedInHousehold('h-a', 'made-up-code-swap-a-0001');
  const b = await signedInHousehold('h-b', 'made-up-code-swap-b-0001');
  await renameHousehold('h-a', 'h-tmp');
  await renameHousehold('h-b', 'h-a');
  await renameHousehold('h-tmp', 'h-b');
  assert.equal((await auth.readSession(a, url))?.h, 'h-b');
  assert.equal((await auth.readSession(b, url))?.h, 'h-a');
});

test('a household whose link was replaced or removed is still signed out, renamed or not', async () => {
  await site();
  const replaced = await signedInHousehold('h-new-link', 'made-up-code-replaced-01');
  await renameHousehold('h-new-link', 'h-new-link-2');
  await db().prepare('UPDATE households SET code_hash = ? WHERE id = ?').bind(await auth.sha256('link:made-up-code-replaced-02'), 'h-new-link-2').run();
  assert.equal(await auth.readSession(replaced, url), null);

  const removed = await signedInHousehold('h-gone', 'made-up-code-removed-001');
  await renameHousehold('h-gone', 'h-gone-2');
  await db().prepare("UPDATE households SET status = 'uninvited', code_hash = NULL WHERE id = ?").bind('h-gone-2').run();
  assert.equal(await auth.readSession(removed, url), null);
});

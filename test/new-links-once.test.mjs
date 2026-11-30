// Guards for the guest list's new-link buttons. "Make new links" replaces only the households its question
// listed, and a refresh or second press of it, or of a single household's "Make a new link", changes nothing,
// so links a host was just shown, and may have sent, keep working. Runs the site's own page on the local
// stand-in for D1, and fails if a repeated request or a household added meanwhile gets its link replaced.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const sheet = (...rows) => [head, ...rows.map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const post = async (fields) => {
  const body = new FormData();
  for (const [k, v] of fields) body.append(k, v);
  const res = await container.renderToResponse(guestListPage, { request: new Request('https://x.test/admin/guest-list/', { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return res.text();
};
/** The hidden fields of the form that sends `action`, as the browser would send them. */
const formFor = (html, action) => {
  const form = html.split('<form').find((f) => f.includes(`name="action" value="${action}"`));
  assert.ok(form, `a form for ${action}`);
  return [...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], m[2]]);
};
const hashes = async () => Object.fromEntries((await db().prepare('SELECT id, code_hash FROM households ORDER BY id').all()).results.map((h) => [h.id, h.code_hash]));

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests(sheet(['H1', 'H1-1', 'Ann', 'Lee'], ['H2', 'H2-1', 'Bo', 'Ma']), 'https://x.test');
}

test('Make new links replaces only the households it listed, and only once', async () => {
  await site();
  const fields = formFor(await post([['action', 'unopened-check']]), 'unopened');
  assert.deepEqual(fields.filter(([k]) => k === 'household').map(([, v]) => v), ['H1', 'H2']);
  // A co-host adds a household and is shown its link before the first host answers.
  await importGuests(sheet(['H3', 'H3-1', 'Cy', 'Ng']), 'https://x.test');
  const before = await hashes();

  const first = await post(fields);
  assert.match(first, /2 new personal links/);
  const after = await hashes();
  assert.notEqual(after.H1, before.H1);
  assert.notEqual(after.H2, before.H2);
  assert.equal(after.H3, before.H3, 'the household added meanwhile keeps the link its host was shown');

  // A refresh, or the phone bringing the tab back, sends the same request again.
  const again = await post(fields);
  assert.match(again, /These new links were made already, so nothing changed this time/);
  assert.deepEqual(await hashes(), after, 'the links just shown still work');
});

test('a single household’s new link is made once, however often the page is sent', async () => {
  await site();
  const fields = formFor(await post([['action', 'link-check'], ['id', 'H1']]), 'link');
  assert.ok(fields.some(([k, v]) => k === 'token' && v));
  assert.match(await post(fields), /id="single-link"/);
  const made = await hashes();
  assert.match(await post(fields), /This new link was made already, so nothing changed this time/);
  assert.deepEqual(await hashes(), made);
  // Asking again gives a new question, and that one makes a new link.
  assert.match(await post(formFor(await post([['action', 'link-check'], ['id', 'H1']]), 'link')), /id="single-link"/);
  assert.notEqual((await hashes()).H1, made.H1);
});

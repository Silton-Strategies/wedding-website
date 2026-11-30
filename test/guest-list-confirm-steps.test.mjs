// Guards for the guest list's New link and Remove buttons. Each first shows a question on its own page, so
// a single press never replaces a link a guest already has, or takes a household off, even with scripts
// blocked. Fails if either one acts on the first press.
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
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const post = async (fields) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  const res = await container.renderToResponse(guestListPage, { request: new Request('https://x.test/admin/guest-list/', { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return res.text();
};
const saved = () => db().prepare("SELECT status, code_hash FROM households WHERE id = 'H1'").first();

test('New link and Remove each ask first, and act only on the answer', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests([head, ['H1', 'H1-1', 'Pat', 'Tester', ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const list = await (await container.renderToResponse(guestListPage, { request: new Request('https://x.test/admin/guest-list/'), locals: { session: admin, returnTo: '/admin/guest-list/' } })).text();
  assert.match(list, /value="link-check"/);
  assert.match(list, /value="remove-check"/);
  assert.doesNotMatch(list, /name="action" value="(link|remove)"/, 'the list itself has no one-press New link or Remove');
  const was = await saved();

  assert.match(await post({ action: 'link-check', id: 'H1' }), /id="link-check"[\s\S]*value="link"/);
  assert.deepEqual(await saved(), was);
  assert.match(await post({ action: 'link', id: 'H1' }), /id="single-link"/);
  assert.notEqual((await saved()).code_hash, was.code_hash);

  const ask = await post({ action: 'remove-check', id: 'H1' });
  assert.match(ask, /id="remove-check"[\s\S]*value="remove"/);
  assert.equal((await saved()).status, 'invited');
  const field = (name) => ask.match(new RegExp(`name="${name}" value="([^"]*)"`))[1];
  await post({ action: 'remove', id: 'H1', mark: field('mark'), token: field('token') });
  assert.equal((await saved()).status, 'uninvited');
});

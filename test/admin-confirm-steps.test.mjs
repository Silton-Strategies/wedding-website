// Removing a shared-password reply and signing everyone out can't be taken back. A browser prompt asks first
// only when JavaScript runs, so the page itself asks. These fail if one press on either button acts at once again.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema } = await import('../src/lib/db.ts');
const container = await experimental_AstroContainer.create();

const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const sqlite = () => globalThis.testEnv.DB.sqlite;
const count = (sql) => sqlite().prepare(sql).get()?.n ?? 0;

async function render(name, { path, form } = {}) {
  const init = { method: form ? 'POST' : 'GET', headers: {} };
  if (form) { init.body = new URLSearchParams(Object.entries(form)); init.headers['content-type'] = 'application/x-www-form-urlencoded'; }
  const res = await container.renderToResponse((await import(`../src/pages/${name}.astro`)).default, { request: new Request(`https://x.test${path}`, init), locals: { session: admin, returnTo: path } });
  return { res, html: res.status >= 300 && res.status < 400 ? '' : await res.text() };
}

// Written straight to the table, so this runs whatever events this site's own config opens to the shared password.
const addReply = (id, name) => sqlite().prepare('INSERT INTO open_replies (id, name, email, attending, adults) VALUES (?, ?, ?, 1, 1)').run(id, name, `${id}@example.com`);

test('Remove on a shared-password reply asks on the page first, and only the answer removes it', async () => {
  await site();
  addReply('o1', 'Rory Example');
  const list = await render('admin/index', { path: '/admin/' });
  assert.doesNotMatch(list.html, /<form[^>]*data-confirm/, 'the question no longer depends on JavaScript');
  assert.match(list.html, /name="action" value="open-remove-check"/);

  const asked = await render('admin/index', { path: '/admin/', form: { action: 'open-remove-check', open_id: 'o1' } });
  assert.equal(asked.res.status, 200);
  assert.match(text(asked.html), /Remove Rory Example’s reply\? It stops counting, and this can’t be undone\./);
  assert.match(asked.html, /name="action" value="open-remove"/);
  assert.match(asked.html, /href="\/admin\/"[^>]*>Cancel</);
  assert.equal(count('SELECT COUNT(*) AS n FROM open_replies'), 1, 'asking removes nothing');

  const removed = await render('admin/index', { path: '/admin/', form: { action: 'open-remove', open_id: 'o1' } });
  assert.equal(removed.res.status, 302);
  assert.equal(removed.res.headers.get('location'), '/admin/?removed=1');
  assert.equal(count('SELECT COUNT(*) AS n FROM open_replies'), 0);

  const late = await render('admin/index', { path: '/admin/', form: { action: 'open-remove-check', open_id: 'o1' } });
  assert.match(text(late.html), /That reply was already removed\./);
});

test('Removing a guest’s newest shared-password reply says the older one it replaced counts again', async () => {
  await site();
  const add = (id, attending, adults, at) => sqlite().prepare('INSERT INTO open_replies (id, name, email, attending, adults, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, 'Pat Lee', 'pat@example.com', attending, adults, at);
  add('old', 1, 4, '2026-01-01 10:00:00');
  add('new', 0, 0, '2026-01-02 10:00:00');
  const newest = await render('admin/index', { path: '/admin/', form: { action: 'open-remove-check', open_id: 'new' } });
  assert.match(text(newest.html), /It replaced an older reply, which counts again in its place: Pat Lee’s reply from [^(]+\(yes for 4\)/);
  const older = await render('admin/index', { path: '/admin/', form: { action: 'open-remove-check', open_id: 'old' } });
  assert.doesNotMatch(text(older.html), /counts again/);
  const since = await render('admin/index', { path: '/admin/', form: { action: 'open-since-check', since: '2026-01-02T00:00' } });
  assert.match(text(since.html), /which counts again once they’re gone: Pat Lee’s reply from [^(]+\(yes for 4\)/);
});

test('Sign everyone out asks on the page first, and only the answer signs anyone out', async () => {
  await site();
  const key = () => sqlite().prepare("SELECT value FROM settings WHERE key = 'signing_key'").get()?.value ?? null;
  const page = await render('admin/settings', { path: '/admin/settings/' });
  assert.match(page.html, /name="action" value="sign-out-check"/);
  assert.doesNotMatch(page.html, /data-confirm="Sign out/, 'the question no longer depends on JavaScript');

  const before = key();
  const asked = await render('admin/settings', { path: '/admin/settings/', form: { action: 'sign-out-check' } });
  assert.equal(asked.res.status, 200);
  assert.match(text(asked.html), /Sign out every guest, household and admin, on every device\?/);
  assert.match(asked.html, /name="action" value="sign-out-everyone"/);
  assert.doesNotMatch(text(asked.html), /Everyone was signed out/);
  assert.equal(key(), before, 'asking keeps every sign-in');

  const out = await render('admin/settings', { path: '/admin/settings/', form: { action: 'sign-out-everyone' } });
  assert.match(text(out.html), /Everyone was signed out, you too\./);
  assert.notEqual(key(), before);
});

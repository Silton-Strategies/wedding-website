// Guards for a save of new personal links that runs out of time but still finishes, as a slow database can:
// the page must not say no link was saved, the recovery must still offer those households, and the links
// that did show must not be offered for replacing. Runs the site's own code on the local stand-in for D1.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, linksShown, newLinksForUnopened } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const sheet = (n) => [header, ...Array.from({ length: n }, (_, i) => [`H${i}`, `H${i}-1`, `N${i}`, 'Tester', ...slugs.map(() => 'Y')].join(','))].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const count = async (sql) => (await db().prepare(sql).first()).n;
async function render(form) {
  const init = { method: form ? 'POST' : 'GET', headers: {} };
  if (form) {
    init.body = new URLSearchParams(Object.entries(form));
    init.headers['content-type'] = 'application/x-www-form-urlencoded';
  }
  const res = await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, init), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return text(await res.text());
}
async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const linkSave = /SET code_hash = \?, opened_at = NULL, link_batch/;
/** The `n`th batch that saves links is saved, then reported as late, the way the site's own wait reports it. */
function late(n = 1) {
  const DB = globalThis.testEnv.DB;
  const real = DB.batch.bind(DB);
  let seen = 0;
  DB.batch = async (stmts) => {
    const out = await real(stmts);
    if (stmts.some((s) => linkSave.test(s.sql)) && ++seen === n) {
      DB.batch = real;
      throw new Error('The database didn’t answer within 10 seconds.');
    }
    return out;
  };
}

test('links saved by an Apply whose save ran out of time are offered by the recovery on the same page', async () => {
  await site();
  const csv = sheet(2);
  const preview = await importGuests(csv, origin, { preview: true });
  late();
  const page = await render({ action: 'apply', csv, plan: preview.plan, token: 'slow1' });
  assert.equal(await count("SELECT COUNT(*) AS n FROM households WHERE code_hash IS NOT NULL"), 2, 'the late save did finish');
  assert.doesNotMatch(page, /before any new personal link was saved/);
  assert.doesNotMatch(page, /Every household in the sheet already had one/);
  assert.match(page, /Others were saved without showing here/);
  assert.match(page, /An import didn’t finish/, 'the recovery is offered right away');
  const offered = await newLinksForUnopened(origin, { preview: true, unshown: true });
  assert.deepEqual(offered.households.map((h) => h.id).sort(), ['H0', 'H1']);
  // A fresh import finds nothing to do, so the recovery is the one way to get these links.
  assert.equal((await importGuests(csv, origin, { preview: true })).newLinks, 0);
  const made = await render({ action: 'unshown' });
  assert.match(made, /2 new personal links/);
  assert.equal(await count("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'unshown:%'"), 0);
});

test('links an Apply showed are not offered for replacing when a later part of its links ran out of time', async () => {
  await site();
  const csv = sheet(460);
  const preview = await importGuests(csv, origin, { preview: true });
  late(2);
  const done = await importGuests(csv, origin, { expectPlan: preview.plan, token: 'slow2', markUnshown: true });
  assert.equal(done.linksUnsure, true);
  assert.ok(done.links.length > 0 && done.links.length < 460);
  await linksShown(done.unshown);
  const offered = (await newLinksForUnopened(origin, { preview: true, unshown: true })).households.map((h) => h.id);
  assert.equal(offered.length, 460 - done.links.length, 'only the households whose links nobody saw');
  const shown = new Set(done.links.map((l) => l.id));
  assert.ok(offered.every((id) => !shown.has(id)));
});

test('a recovery whose save ran out of time keeps offering the households it may have given links', async () => {
  await site();
  const csv = sheet(2);
  const preview = await importGuests(csv, origin, { preview: true });
  late();
  await importGuests(csv, origin, { expectPlan: preview.plan, token: 'slow3', markUnshown: true });
  late();
  const page = await render({ action: 'unshown' });
  assert.match(page, /Making links stopped partway/);
  assert.match(page, /An import didn’t finish/);
  const offered = await newLinksForUnopened(origin, { preview: true, unshown: true });
  assert.deepEqual(offered.households.map((h) => h.id).sort(), ['H0', 'H1'], 'the recovery still offers them');
  const made = await newLinksForUnopened(origin, { unshown: true });
  assert.equal(made.links.length, 2);
  assert.equal(made.stopped, false);
  assert.equal(await count("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'unshown:%'"), 0);
});

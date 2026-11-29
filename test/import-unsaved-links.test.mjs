// Guards for an Apply on the Guest list page that stops while it saves its new personal links, as on
// Cloudflare's Error 1102 page: a refresh, the recovery and the household list must all point the host to the
// households left without a link. Runs the site's own code on the local stand-in for D1.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, newLinksForUnopened } = await import('../src/lib/admin.ts');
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

test('an Apply stopped while saving its links leaves households the refresh, the recovery and the list all name', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const d1 = globalThis.testEnv.DB;
  const csv = sheet(30);
  const preview = await importGuests(csv, origin, { preview: true });
  const real = d1.batch.bind(d1);
  // The Worker is stopped while the link batch runs, after every other part was saved.
  d1.batch = async (stmts) => {
    if (stmts.some((s) => /SET code_hash = \?, opened_at = NULL, link_batch/.test(s.sql))) throw new Error('Worker exceeded CPU time limit');
    return real(stmts);
  };
  // As on Cloudflare, the page never finishes, so the mark for its links is never taken off.
  await importGuests(csv, origin, { expectPlan: preview.plan, token: 'tok1', markUnshown: true }).catch(() => {});
  d1.batch = real;
  assert.equal(await count("SELECT COUNT(*) AS n FROM households WHERE status = 'invited' AND code_hash IS NULL"), 30);

  // The host presses refresh on Cloudflare's error page, which sends the same Apply again.
  const again = await render({ action: 'apply', csv, plan: preview.plan, token: 'tok1' });
  assert.match(again, /This import was already applied/);
  assert.match(again, /Use New links for the import that didn’t finish/, 'the refresh points to the recovery, not to links nobody saw');
  assert.doesNotMatch(again, /showed once, on the page that came after the first Apply/);
  assert.match(again, /An import didn’t finish/);

  const offered = await newLinksForUnopened(origin, { preview: true, unshown: true });
  assert.equal(offered.households.length, 30, 'the recovery offers every household left without a link');

  // The household list says which households have no link, for a host who never sees the recovery.
  const list = await render();
  assert.equal((list.match(/No link yet/g) ?? []).length, 30);

  const made = await render({ action: 'unshown' });
  assert.match(made, /30 new personal links/);
  assert.equal(await count("SELECT COUNT(*) AS n FROM households WHERE status = 'invited' AND code_hash IS NULL"), 0);
  assert.equal(await count("SELECT COUNT(*) AS n FROM settings WHERE key LIKE 'unshown:%'"), 0, 'the mark is taken off once the links are shown');
  const after = await render();
  assert.doesNotMatch(after, /No link yet/);
  assert.doesNotMatch(after, /An import didn’t finish/);
});

test('a household that comes back, and whose link wasn’t saved, is offered by the recovery though it opened its old link', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const d1 = globalThis.testEnv.DB;
  const csv = sheet(2);
  const p1 = await importGuests(csv, origin, { preview: true });
  await importGuests(csv, origin, { expectPlan: p1.plan });
  await db().prepare("UPDATE households SET opened_at = datetime('now')").run();
  await db().prepare("UPDATE households SET status = 'uninvited', code_hash = NULL WHERE id = 'H0'").run();
  const p2 = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(p2.comingBack.map((h) => h.id), ['H0']);
  const real = d1.batch.bind(d1);
  d1.batch = async (stmts) => {
    if (stmts.some((s) => /SET code_hash = \?, opened_at = NULL, link_batch/.test(s.sql))) throw new Error('Worker exceeded CPU time limit');
    return real(stmts);
  };
  await importGuests(csv, origin, { expectPlan: p2.plan, token: 'tok2', markUnshown: true }).catch(() => {});
  d1.batch = real;
  const offered = await newLinksForUnopened(origin, { preview: true, unshown: true });
  assert.deepEqual(offered.households.map((h) => h.id), ['H0'], 'only the household without a link, not H1, whose link was already sent and opened');
  const made = await newLinksForUnopened(origin, { unshown: true });
  assert.equal(made.links.length, 1);
  assert.equal(await count("SELECT COUNT(*) AS n FROM households WHERE status = 'invited' AND code_hash IS NULL"), 0);
});

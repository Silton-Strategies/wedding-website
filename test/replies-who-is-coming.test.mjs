// Guards for what a host can read on the admin pages without downloading a list. The Replies page names who in
// each household said yes or no to each event, and narrows the table to households that haven't replied, with
// unopened links first. The import preview puts each new household on its own line, since names the site makes
// up hold commas and "and" themselves. Each runs the site's own code on the local stand-in for D1.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

/** A host's own title may hold ( ) + and the like, which a pattern must take as plain text. */
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const repliesPage = (await import('../src/pages/admin/index.astro')).default;
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const events = config.events;
const slugs = events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const all = slugs.map(() => 'Y');
const header = ['household_id', 'person_id', 'household_name', 'first', 'last', 'adult_or_child', 'family_size', 'children', ...slugs.map(col)].join(',');
const person = (hid, pid, first, last) => [hid, pid, '', first, last, 'adult', '', '', ...all].join(',');
const family = (hid, last, size, kids) => [hid, '', '', '', last, 'adult', size, kids, ...all].join(',');
const sheet = (...rows) => [header, ...rows].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
async function apply(csv) {
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.blockers, []);
  await importGuests(csv, origin, { expectPlan: preview.plan });
  return preview;
}
async function save(hid, fill) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  fill(f, h);
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
}
async function replies(path = '/admin/') {
  const res = await container.renderToResponse(repliesPage, { request: new Request(`${origin}${path}`), locals: { session: admin, returnTo: '/admin/' } });
  return res.text();
}
const rowOf = (html, name) => [...html.matchAll(/<tr[^>]*>[\s\S]*?<\/tr>/g)].map((m) => m[0]).find((r) => text(r).includes(name)) ?? '';

test('a household that is partly coming shows who said yes and no to each event', async () => {
  await site();
  await apply(sheet(person('M', 'M-1', 'Ann', 'Marlow'), person('M', 'M-2', 'Bo', 'Marlow')));
  await save('M', (f, h) => {
    f.set('by', 'M-1');
    for (const p of h.people) for (const s of slugs) f.set(`a:${p.id}:${s}`, p.id === 'M-1' || s !== slugs[0] ? 'yes' : 'no');
  });
  const row = text(rowOf(await replies(), 'Ann and Bo Marlow'));
  assert.match(row, /Who’s coming/);
  assert.match(row, new RegExp(`${escape(events[0].title)} ?: Coming: Ann\\. Not coming: Bo\\.`));
  for (const e of events.slice(1)) assert.match(row, new RegExp(`${escape(e.title)} ?: Coming: Ann and Bo\\.`));
});

test('a family listed by size shows how many are coming to each event', async () => {
  await site();
  await apply(sheet(family('H1', 'Osei', 4, 2)));
  await save('H1', (f) => slugs.forEach((s) => { f.set(`n:${s}:adults`, '2'); f.set(`n:${s}:children`, s === slugs[0] ? '1' : '2'); }));
  const row = text(rowOf(await replies(), 'Osei'));
  assert.match(row, new RegExp(`${escape(events[0].title)} ?: 3 of 4 coming \\(2 adults and 1 child\\)`));
});

test('No reply yet shows only households that haven’t replied, with unopened links first', async () => {
  await site();
  await apply(sheet(person('A', 'A-1', 'Ada', 'Achebe'), person('B', 'B-1', 'Bea', 'Brook'), person('C', 'C-1', 'Cy', 'Cole')));
  await save('A', (f, h) => { f.set('by', 'A-1'); for (const s of slugs) f.set(`a:A-1:${s}`, 'yes'); });
  // Bea opened her link and stopped. Cy's link was never opened, so it may not have reached him.
  await db().prepare("UPDATE households SET opened_at = '2026-01-01 10:00:00' WHERE id = 'B'").run();
  const all = text(await replies());
  assert.match(all, /All households \(3\)/);
  assert.match(all, /No reply yet \(2\)/);
  const html = await replies('/admin/?show=no-reply');
  assert.match(html, /aria-current="page"[^>]*>No reply yet/);
  const shown = text(html);
  assert.doesNotMatch(shown, /Ada Achebe/);
  assert.ok(shown.indexOf('Cy Cole') > 0 && shown.indexOf('Bea Brook') > shown.indexOf('Cy Cole'), 'the unopened link comes first');
  assert.match(shown, /1 hasn’t opened its personal link yet/);
});

test('the import preview puts each new household on its own line', async () => {
  await site();
  const csv = sheet(person('Q', 'Q-1', 'Dana', 'Quill'), person('Q', 'Q-2', 'Chris', 'Quill'), person('Q', 'Q-3', 'Pip', 'Quill'), person('R', 'R-1', 'Moss', 'Abara'));
  const init = { method: 'POST', body: new URLSearchParams({ action: 'preview', csv }), headers: { 'content-type': 'application/x-www-form-urlencoded' } };
  const res = await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, init), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  const html = await res.text();
  const { addedNames } = await importGuests(csv, origin, { preview: true });
  assert.ok(addedNames.some((x) => x.includes(',')), 'a made-up household name holds a comma');
  for (const name of addedNames) assert.match(html, new RegExp(`<li[^>]*>${name}</li>`));
});

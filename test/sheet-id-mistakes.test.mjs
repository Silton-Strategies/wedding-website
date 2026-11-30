// Guards for sheets that would hand one family's details to another or count guests twice: ids reused for
// another family, the template's example ids, a whole sheet whose ids a spreadsheet changed, names whose
// letters became question marks, a family_size that isn't a whole number, and the page after an Apply that
// stopped. Runs the site's own code on the local stand-in for D1, and fails if any of them comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, sheetTemplate } = await import('../src/lib/admin.ts');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', 'family_size', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const sheet = (...rows) => [head, ...rows.map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');
const origin = 'https://x.test';
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const render = async (fields) => {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) body.append(k, x);
  return text(await (await container.renderToResponse(guestListPage, { request: new Request(`${origin}/admin/guest-list/`, { method: 'POST', body }), locals: { session: admin, returnTo: '/admin/guest-list/' } })).text());
};
async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const apply = async (csv, opts = {}) => {
  const p = await importGuests(csv, origin, { preview: true, ...opts });
  assert.deepEqual(p.blockers, []);
  return importGuests(csv, origin, { expectPlan: p.plan, ...opts });
};
const saved = (id) => db().prepare('SELECT name, code_hash, access_note FROM households WHERE id = ?').bind(id).first();

async function satos() {
  await site();
  await apply(sheet(['R2', 'R2-1', 'Kim', 'Sato', ''], ['R2', 'R2-2', 'Ren', 'Sato', '']));
  const h = await loadHousehold('R2');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  f.set('by', 'R2-1');
  for (const s of slugs) { f.set(`a:R2-1:${s}`, 'yes'); f.set(`a:R2-2:${s}`, 'yes'); }
  f.set('access_detail', 'Kim uses a wheelchair');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
}
const ortiz = sheet(['R2', 'R2-1', 'Dana', 'Ortiz', ''], ['R2', 'R2-2', 'Eli', 'Ortiz', '']);

test('ids reused for another family start over, so the first family’s link never opens the second’s reply', async () => {
  await satos();
  const before = await saved('R2');
  assert.equal(before.access_note, 'Kim uses a wheelchair');
  const p = await importGuests(ortiz, origin, { preview: true });
  assert.deepEqual(p.newFamily, [{ id: 'R2', name: 'Dana and Eli Ortiz', was: 'Kim and Ren Sato', kept: false }]);
  assert.deepEqual(p.renames, [], 'nobody is said to keep the Satos’ answers');
  const done = await importGuests(ortiz, origin, { expectPlan: p.plan });
  assert.deepEqual(done.links.map((l) => l.id), ['R2'], 'the Ortiz family gets a link of its own');
  const after = await saved('R2');
  assert.notEqual(after.code_hash, before.code_hash, 'the Satos’ link stops working');
  assert.equal(after.access_note, null);
  assert.equal((await db().prepare("SELECT COUNT(*) AS n FROM replies WHERE person_id LIKE 'R2-%'").first()).n, 0);
});

test('a family whose names were only fixed keeps its link and reply when the host says so', async () => {
  await satos();
  const before = await saved('R2');
  const page = await render({ action: 'preview', csv: ortiz });
  assert.match(page, /Household R2 was Kim and Ren Sato and is now Dana and Eli Ortiz, with none of the same names, so it’s treated as another family/);
  assert.match(page, /Check again/);
  const kept = await render({ action: 'preview', csv: ortiz, keep: 'R2' });
  assert.match(kept, /You said it’s the same family, so it keeps its personal link, reply and note/);
  await apply(ortiz, { keepFor: ['R2'] });
  assert.equal((await saved('R2')).code_hash, before.code_hash);
  assert.equal((await saved('R2')).access_note, before.access_note);
});

test('the sheet template’s example rows use ids no host would give a real household', () => {
  assert.doesNotMatch(sheetTemplate(), /\bH00\d/);
  assert.match(sheetTemplate(), /\nEX1,EX1-1,/);
});

test('a sheet whose household ids a spreadsheet changed is stopped before it counts every household twice', async () => {
  await site();
  await apply(sheet(['M1', 'M1-1', 'Ann', 'Lee', ''], ['M2', 'M2-1', 'Bo', 'Ma', ''], ['M3', 'M3-1', 'Cy', 'Ng', '']));
  const p = await importGuests(sheet(['1', '1/1/2027', 'Ann', 'Lee', ''], ['2', '1/2/2027', 'Bo', 'Ma', ''], ['3', '1/3/2027', 'Cy', 'Ng', '']), origin, { preview: true });
  assert.ok(p.blockers.some((b) => /^3 of the 3 households new to the guest list have the same name as a household that’s still invited/.test(b)), p.blockers.join('\n'));
  // One new household that shares a name is still only a note.
  const one = await importGuests(sheet(['M1', 'M1-1', 'Ann', 'Lee', ''], ['M2', 'M2-1', 'Bo', 'Ma', ''], ['9', '9-1', 'Cy', 'Ng', '']), origin, { preview: true });
  assert.ok(!one.blockers.some((b) => /new to the guest list have the same name/.test(b)));
});

test('a name with a question mark where a letter was stops the import', async () => {
  await site();
  const p = await importGuests(sheet(['H1', 'H1-1', 'Ma?gorzata', '?ukasiewicz', ''], ['H2', 'H2-1', 'Nguy?n', 'V?n An', ''], ['H3', 'H3-1', 'Guest?', 'Ng', '']), origin, { preview: true });
  assert.ok(p.blockers.some((b) => /^Rows 2 and 3 have names with a question mark where a letter should be, like “Ma\?gorzata \?ukasiewicz”/.test(b)), p.blockers.join('\n'));
});

test('a family_size that isn’t a whole number is reported', async () => {
  await site();
  const p = await importGuests(sheet(['F1', '', '', 'Okafor', '4.5']), origin, { preview: true });
  assert.ok(p.problems.some((x) => /Row 2 has “4\.5” in family_size, read as 4 places\. family_size takes how many of the family are invited, as a whole number/.test(x)), p.problems.join('\n'));
});

test('the page after Apply says what came of it: new and existing households, or that it stopped', async () => {
  await site();
  await apply(sheet(['H1', 'H1-1', 'Ann', 'Lee', '']));
  const csv = sheet(['H1', 'H1-1', 'Ann', 'Lee', ''], ['H2', 'H2-1', 'Bo', 'Ma', '']);
  const p = await importGuests(csv, origin, { preview: true });
  const done = await render({ action: 'apply', csv, plan: p.plan, token: 't1' });
  assert.match(done, /The sheet is applied It has 2 households and 2 people\. 1 household is new, and 1 was already on the guest list\./);

  const csv2 = sheet(['H1', 'H1-1', 'Ann', 'Lee', ''], ['H2', 'H2-1', 'Bo', 'Ma', ''], ['H3', 'H3-1', 'Cy', 'Ng', '']);
  const p2 = await importGuests(csv2, origin, { preview: true });
  globalThis.testEnv.DB.failBatchWith = /INSERT INTO households/;
  const stopped = await render({ action: 'apply', csv: csv2, plan: p2.plan, token: 't2' });
  assert.match(stopped, /The import stopped partway/);
  assert.doesNotMatch(stopped, /The sheet is applied|Imported \d/);
});

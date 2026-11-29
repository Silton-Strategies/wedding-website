// Guards for the children of a family listed by size. A sheet that leaves out the children column, leaves
// its cell empty, or comes back from the guest list download after the family was removed must never turn
// a child who said yes into an adult or a place of unknown age on the caterer's list. Each one fails if the
// problem comes back. Runs the site's own code on the local stand-in for D1.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, summary, sheetColumns, toCsv, guestListSheet } = await import('../src/lib/admin.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const origin = 'https://x.test';
/** A sheet in the given columns, every event Y unless a row says otherwise. */
const sheet = (rows, columns = sheetColumns()) => toCsv([columns, ...rows.map((r) => columns.map((c) => r[c] ?? (slugs.map(col).includes(c) ? 'Y' : '')))]);
const okafor = (more = {}) => ({ household_id: 'H3', last: 'Okafor', adult_or_child: 'adult', family_size: '4', children: '2', ...more });

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
async function apply(csv) {
  const p = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(p.blockers, []);
  const done = await importGuests(csv, origin, { expectPlan: p.plan });
  assert.equal(done.refused, undefined);
  return p;
}
/** The family says 2 adults and 1 child are coming to every event. */
async function reply() {
  const h = await loadHousehold('H3');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  for (const s of slugs) { f.set(`n:${s}:adults`, '2'); f.set(`n:${s}:children`, '1'); }
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
}
// The summary lists events by date, so both sides are put in the order of their slugs.
const bySlug = (rows) => rows.sort((a, b) => a[0].localeCompare(b[0]));
const numbers = async () => bySlug((await summary()).counts.map((c) => [c.slug, c.yesAdults, c.yesKids, c.yesPlaces]));
const expected = bySlug(slugs.map((s) => [s, 2, 1, 0]));

test('a sheet without the children column keeps the family’s children, and says it does', async () => {
  await site();
  await apply(sheet([okafor()]));
  await reply();
  assert.deepEqual(await numbers(), expected);
  const p = await apply(sheet([okafor()], sheetColumns().filter((c) => c !== 'children')));
  assert.ok(p.keptColumns.includes('children'));
  assert.deepEqual(p.recounted, [], 'nothing about the family’s places changes');
  assert.deepEqual(await numbers(), expected);
});

test('a sheet of named people only has no need for the children column', async () => {
  await site();
  const named = { household_id: 'H1', person_id: 'H1-1', first: 'Ann', last: 'Lee', adult_or_child: 'adult' };
  await apply(sheet([named]));
  const p = await apply(sheet([named], sheetColumns().filter((c) => c !== 'children')));
  assert.ok(!p.keptColumns.includes('children'));
});

test('an empty children cell keeps the children saved, and the preview says how to change that', async () => {
  await site();
  await apply(sheet([okafor()]));
  await reply();
  const p = await apply(sheet([okafor({ children: '' })]));
  assert.ok(p.problems.some((x) => /leaves children empty for household H3, which has 2 children saved/.test(x)), p.problems.join('\n'));
  assert.deepEqual(await numbers(), expected);
  // A new family with the cell empty still reads adult_or_child, as before.
  await apply(sheet([okafor(), { household_id: 'H4', last: 'Lund', adult_or_child: 'child', family_size: '2', children: '' }]));
  assert.equal(globalThis.testEnv.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM people WHERE household_id = 'H4' AND is_child = 1").get().n, 2);
});

test('the guest list download of a removed family keeps its children, so bringing it back keeps its reply', async () => {
  await site();
  await apply(sheet([{ household_id: 'H1', person_id: 'H1-1', first: 'Ann', last: 'Lee', adult_or_child: 'adult' }, okafor()]));
  await reply();
  // The host takes the family off with Remove, then keeps working from the downloaded sheet.
  await db().prepare("UPDATE households SET status = 'uninvited', code_hash = NULL WHERE id = 'H3'").run();
  await apply(await guestListSheet());
  const download = await guestListSheet();
  const cells = (line) => Object.fromEntries(sheetColumns().map((c, i) => [c, line.split(',')[i]]));
  const row = cells(download.split('\r\n').find((l) => l.startsWith('H3,')));
  assert.equal(row.children, '2');
  assert.equal(row.status, 'uninvited');
  // Bringing the family back: the host changes its status to invited in the downloaded sheet.
  await apply(download.replace(/^(H3,.*),uninvited\r$/m, '$1,invited\r'));
  assert.deepEqual(await numbers(), expected);
});

test('a family whose children are taken off is told how its numbers count now, not promised the old split', async () => {
  await site();
  await apply(sheet([okafor()]));
  await reply();
  const p = await apply(sheet([okafor({ children: '0' })]));
  assert.equal(p.recounted.length, 1);
  for (const line of p.recounted[0].kept) assert.match(line, /2 adults and 1 child coming, counted now as 3 coming$/);
  assert.deepEqual(await numbers(), bySlug(slugs.map((s) => [s, 0, 0, 3])));
});

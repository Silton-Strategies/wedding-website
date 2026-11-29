// Guards for the name the site gives a household when the sheet leaves household_name empty. People with
// different last names often make one family, so they are greeted by first names, never as "families", and
// only a family listed by size, where the last name is all the host gave, is called "The Okafor family".
// A name the site made earlier keeps following the people instead of being kept as if the host typed it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, guestListSheet, sheetColumns } = await import('../src/lib/admin.ts');
const { householdName, madeName, readSheet } = await import('../src/lib/sheet.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const all = slugs.map(() => 'Y');
const origin = 'https://x.test';

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const nameOf = async (id) => (await db().prepare('SELECT name FROM households WHERE id = ?').bind(id).first())?.name;

test('a household whose last names differ is named by first names, never as families', () => {
  const blended = [{ first: 'Jamie', last: 'Park' }, { first: 'Morgan', last: 'Ellis' }, { first: 'Sky', last: 'Park-Ellis' }];
  assert.equal(householdName(blended, false), 'Jamie, Morgan and Sky');
  assert.equal(householdName([{ first: 'Dana', last: 'Cohen' }, { first: 'Chris', last: 'Levi' }, { first: 'Noa', last: 'Cohen' }], false), 'Dana, Chris and Noa');
  assert.doesNotMatch(householdName(blended, false), /famil/i);
});

test('people who share a last name are named by first names with it, and a family listed by size by its last name', () => {
  assert.equal(householdName([{ first: 'Sam', last: 'Rivera' }, { first: 'Lee', last: 'Rivera' }, { first: 'Ari', last: 'Rivera' }], false), 'Sam, Lee and Ari Rivera');
  assert.equal(householdName([{ first: 'Sam', last: 'Rivera' }, { first: 'Lee', last: 'Rivera' }], false), 'Sam and Lee Rivera');
  assert.equal(householdName([{ first: '', last: 'Okafor' }], true), 'The Okafor family');
  assert.equal(householdName([{ first: '', last: '' }], true, 'H3'), 'Household H3');
});

test('a name the site once made as "The Lee family" or "The Park and Ellis families" still counts as made', () => {
  const lees = [{ first: 'Ann', last: 'Lee' }, { first: 'Bo', last: 'Lee' }, { first: 'Cy', last: 'Lee' }];
  assert.ok(madeName('The Lee family', lees, false));
  assert.ok(madeName('Ann, Bo and Cy Lee', lees, false));
  assert.ok(madeName('The Park and Ellis families', [{ first: 'Ann', last: 'Park' }, { first: 'Bo', last: 'Ellis' }, { first: 'Cy', last: 'Ellis' }], false));
  assert.ok(!madeName('Grandma Ann and family', lees, false));
});

test('a household saved with an older made name takes the new one on import, and the download leaves it blank', async () => {
  await site();
  const head = ['household_id', 'person_id', 'first', 'last', ...slugs.map(col)].join(',');
  const rows = [['H1', 'H1-1', 'Jamie', 'Park'], ['H1', 'H1-2', 'Morgan', 'Ellis'], ['H1', 'H1-3', 'Sky', 'Ellis']].map((r) => [...r, ...all].join(','));
  const sheet = [head, ...rows].join('\n');
  await importGuests(sheet, origin);
  assert.equal(await nameOf('H1'), 'Jamie, Morgan and Sky');
  // As a site saved it before the wording changed.
  await db().prepare("UPDATE households SET name = 'The Park and Ellis families' WHERE id = 'H1'").run();
  const download = readSheet(await guestListSheet()).rows.filter((r) => r.cells.household_id === 'H1');
  assert.ok(download.every((r) => r.cells.household_name === ''), 'the made name isn’t written out as one the host typed');
  assert.ok(sheetColumns().includes('household_name'));
  // A sheet without the household_name column lets the made name follow the people.
  await importGuests(sheet, origin);
  assert.equal(await nameOf('H1'), 'Jamie, Morgan and Sky');
});

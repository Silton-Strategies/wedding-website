// Guards for a family listed by size. It is one row, so a household_id with a family_size row and any other
// row stops the import, and so does a row elsewhere that takes one of the family's numbered places. Either
// way, going ahead would count, greet or drop the wrong people.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');

const slugs = config.events.map((e) => e.slug);
const yes = slugs.map(() => 'Y');
const head = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'family_size', 'children', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const origin = 'https://x.test';

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const people = async () => (await db().prepare('SELECT COUNT(*) AS n FROM people').first()).n;

test('a household_id with a family_size row and a named row stops the import', async () => {
  await site();
  const csv = [head, ['H5', '', '', 'Okafor', 'adult', '2', '0', ...yes].join(','), ['H5', 'H5-9', 'Pat', 'Okafor', 'adult', '', '', ...yes].join(',')].join('\n');
  const preview = await importGuests(csv, origin, { preview: true });
  assert.equal(preview.blockers.length, 1);
  assert.match(preview.blockers[0], /^Row 2 lists household H5 as a family by its family_size, and row 3 lists household H5 too\./);
  const applied = await importGuests(csv, origin);
  assert.equal(applied.previewOnly, true);
  assert.equal(await people(), 0);
});

test('two family_size rows for one household stop the import, whichever row comes first', async () => {
  await site();
  const named = ['H5', 'H5-1', 'Pat', 'Okafor', 'adult', '', '', ...yes].join(',');
  const family = ['H5', '', '', 'Okafor', 'adult', '3', '1', ...yes].join(',');
  for (const rows of [[named, family], [family, family]]) {
    const preview = await importGuests([head, ...rows].join('\n'), origin, { preview: true });
    assert.equal(preview.blockers.length, 1, rows.join(' / '));
    assert.match(preview.blockers[0], /A family listed by size is one row with no first name/);
  }
});

test('a row in another household that takes a family’s numbered place stops the import instead of skipping the family', async () => {
  await site();
  const csv = [head, ['H9', 'H5-1', 'Sam', 'Lee', 'adult', '', '', ...yes].join(','), ['H5', '', '', 'Okafor', 'adult', '2', '0', ...yes].join(',')].join('\n');
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.blockers, ['Row 3 lists a family in household H5, which numbers its places H5-1 to H5-2. But row 2 already uses H5-1 as a person_id. Give that row a person_id nobody has used, or give this family another household_id.']);
  assert.equal((await importGuests(csv, origin)).previewOnly, true);
  assert.equal(await people(), 0);
});

test('a family listed by size on its own row still imports', async () => {
  await site();
  const csv = [head, ['H5', '', '', 'Okafor', 'adult', '2', '0', ...yes].join(','), ['H6', 'H6-1', 'Pat', 'Lee', 'adult', '', '', ...yes].join(',')].join('\n');
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.blockers, []);
  await importGuests(csv, origin, { expectPlan: preview.plan });
  assert.equal(await people(), 3);
});

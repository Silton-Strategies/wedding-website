// Guards for two messy sheets. A cell pasted from a web page or a chat can carry a character nobody sees, and
// in an id that reads as another person, who is added while the real one is taken off, though the preview
// shows the same id twice. And a title row above the header makes the real header read as a guest, so the
// host must be told which row is the header. Fails if an invisible character changes who a row is, if a name
// loses a joiner its script needs, or if a title row gets the message about missing columns.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { readSheet } = await import('../src/lib/sheet.ts');

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', 'email', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const row = (...cells) => [...cells, ...slugs.map(() => 'Y')].join(',');
const origin = 'https://x.test';

test('invisible characters pasted into an id, email or Y cell are dropped, and a name keeps the joiners its script needs', () => {
  const zwsp = '​', wj = '⁠', shy = '­', zwnj = '‌';
  const { rows } = readSheet([head, row(`Z1${wj}`, `Z1-1${zwsp}`, `Ann${shy}`, 'Ng', `ann${zwsp}@example.com`)].join('\n'));
  assert.equal(rows[0].cells.household_id, 'Z1');
  assert.equal(rows[0].cells.person_id, 'Z1-1');
  assert.equal(rows[0].cells.email, 'ann@example.com');
  assert.equal(rows[0].cells.first, 'Ann');
  // A Persian name written with a zero-width non-joiner is spelled differently without it.
  const persian = `مه${zwnj}سا`;
  assert.equal(readSheet([head, row('Z2', 'Z2-1', persian, 'Ng', '')].join('\n')).rows[0].cells.first, persian);
});

test('a sheet pasted again with a zero-width space in a person_id changes nobody', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const clean = [head, row('Z1', 'Z1-1', 'Ann', 'Ng', 'ann@example.com')].join('\n');
  const first = await importGuests(clean, origin, { preview: true });
  await importGuests(clean, origin, { expectPlan: first.plan });
  const pasted = await importGuests([head, row('Z1', 'Z1-1​', 'Ann', 'Ng', 'ann@example.com')].join('\n'), origin, { preview: true });
  assert.deepEqual(pasted.addedPeople, []);
  assert.deepEqual(pasted.lostPeople, []);
  assert.deepEqual(pasted.blockers, []);
});

test('a title row above the header says which row is the header, not that columns are missing', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  for (const [title, at] of [['Avery guest list 2027', 'Row 1'], ['sep=,', 'Row 1'], ['\nOur guests,,,', 'Row 2']]) {
    const r = await importGuests([title, head, row('Z1', 'Z1-1', 'Ann', 'Ng', '')].join('\n'), origin, { preview: true });
    assert.equal(r.blockers.length, 1, title);
    assert.match(r.blockers[0], new RegExp(`^${at} isn’t the header row.* The header row, with household_id, is row \\d\\. Delete the row above it, then import again\\.$`), title);
    assert.equal(r.households, 0);
  }
  // A sheet whose header is in the first row is read as before.
  assert.deepEqual((await importGuests([head, row('Z1', 'Z1-1', 'Ann', 'Ng', '')].join('\n'), origin, { preview: true })).blockers, []);
});

// Guards for household ids made only of digits, which a spreadsheet changes: 003 becomes 3, and a person id
// the site makes from them, like 1-1, can become a date. A family listed by size whose id lost its zeros keeps
// its link and reply instead of being added a second time, and the preview warns before such ids are used.
// Each one fails if the problem comes back. Runs the site's own code on the local stand-in for D1.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, summary, sheetColumns, toCsv } = await import('../src/lib/admin.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const origin = 'https://x.test';
const sheet = (rows) => toCsv([sheetColumns(), ...rows.map((r) => sheetColumns().map((c) => r[c] ?? (slugs.map(col).includes(c) ? 'Y' : '')))]);
const sqlite = () => globalThis.testEnv.DB.sqlite;

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
async function apply(csv) {
  const p = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(p.blockers, []);
  await importGuests(csv, origin, { expectPlan: p.plan });
  return p;
}
const guests = (zeros, size = '4') => [
  { household_id: zeros ? '001' : '1', person_id: 'P1-1', first: 'Ann', last: 'Lee', adult_or_child: 'adult' },
  { household_id: zeros ? '002' : '2', person_id: 'P2-1', first: 'Bo', last: 'Ma', adult_or_child: 'adult' },
  { household_id: zeros ? '003' : '3', last: 'Okafor', adult_or_child: 'adult', family_size: zeros ? '4' : size },
];
const counts = async () => (await summary()).counts.map((c) => [c.slug, c.invited, c.yesPlaces]);

test('a family listed by size whose household_id lost its zeros keeps its link and reply', async () => {
  await site();
  await apply(sheet(guests(true)));
  const h = await loadHousehold('003');
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  for (const s of slugs) f.set(`n:${s}`, '4');
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
  const link = sqlite().prepare("SELECT code_hash FROM households WHERE id = '003'").get().code_hash;
  const before = await counts();

  // A spreadsheet turned 001, 002 and 003 into 1, 2 and 3.
  const p = await apply(sheet(guests(false)));
  assert.deepEqual(p.householdRenames.map((r) => [r.from, r.to]).sort(), [['001', '1'], ['002', '2'], ['003', '3']]);
  assert.deepEqual(p.addedNames, []);
  assert.deepEqual(p.recounted, []);
  assert.deepEqual(await counts(), before, 'nobody is added twice, and the family’s 4 still count');
  assert.equal(sqlite().prepare("SELECT code_hash FROM households WHERE id = '3'").get().code_hash, link, 'the link the family has still opens its page');
  assert.equal(sqlite().prepare("SELECT COUNT(*) AS n FROM households WHERE status = 'invited'").get().n, 3);

  // The next sheet, with the ids as they are now, changes nothing.
  const again = await importGuests(sheet(guests(false)), origin, { preview: true });
  assert.deepEqual([again.added, again.removed, again.householdRenames.length, again.recounted.length], [0, 0, 0, 0]);
});

test('a new household with the name of one left out of the sheet is pointed out before it is added twice', async () => {
  await site();
  await apply(sheet(guests(true)));
  // The ids lost their zeros and the family grew, so the site can't tell it's the same one.
  const p = await importGuests(sheet(guests(false, '5')), origin, { preview: true });
  assert.ok(p.addedNames.includes('The Okafor family'));
  assert.ok(p.problems.some((x) => /The Okafor family \(household 3\) is new to the guest list, but household 003 has the same name/.test(x)), p.problems.join('\n'));
});

test('the preview warns when the site would make person ids from a household_id of digits only', async () => {
  await site();
  const digits = await importGuests(sheet([{ household_id: '7', first: 'Cy', last: 'Ng' }, { household_id: '8', last: 'Ode', family_size: '2' }]), origin, { preview: true });
  assert.ok(digits.problems.some((x) => /Households 7 and 8 have household_ids made only of digits\. The person_ids the site makes from them, like 7-1, look like dates/.test(x)), digits.problems.join('\n'));
  const lettered = await importGuests(sheet([{ household_id: 'H7', first: 'Cy', last: 'Ng' }, { household_id: 'H9', person_id: 'H9-1', first: 'Di', last: 'Ng' }]), origin, { preview: true });
  assert.ok(!lettered.problems.some((x) => /made only of digits|reads as a date/.test(x)), 'lettered ids are left alone');
  // Typed person_ids don't keep the household_id from changing, so a household of digits is named either way.
  const typed = await importGuests(sheet([{ household_id: '9', person_id: '9-1', first: 'Di', last: 'Ng' }, { household_id: '9', person_id: '9-2', first: 'Ed', last: 'Ng' }]), origin, { preview: true });
  assert.ok(typed.problems.some((x) => /Household 9 has a household_id made only of digits\. A person_id like 9-1 looks like a date/.test(x)), typed.problems.join('\n'));
  // A household already on the guest list keeps its id, because changing it now could cost it its reply.
  await apply(sheet([{ household_id: '7', first: 'Cy', last: 'Ng' }]));
  const later = await importGuests(sheet([{ household_id: '7', first: 'Cy', last: 'Ng' }]), origin, { preview: true });
  assert.ok(!later.problems.some((x) => /made only of digits/.test(x)));
});

test('the preview warns about person_ids a spreadsheet already turned into dates', async () => {
  await site();
  const rows = [['H9', '1-Sep', 'Di'], ['H9', '2-Sep', 'Ed'], ['H8', '9/1/2026', 'Fay'], ['H7', '2026-09-01', 'Gil'], ['H6', 'Ann-1', 'Ann'], ['H5', 'H5-1', 'Hal']];
  const p = await importGuests(sheet(rows.map(([household_id, person_id, first]) => ({ household_id, person_id, first, last: 'Ng' }))), origin, { preview: true });
  const line = p.problems.find((x) => /reads as a date/.test(x)) ?? '';
  assert.match(line, /^Rows 2, 3, 4 and 5 have person_ids that a spreadsheet reads as a date, like 1-Sep\./, p.problems.join('\n'));
  // Someone already saved under such an id keeps it without a word, since changing it now would cost their answers.
  await apply(sheet([{ household_id: 'H9', person_id: '1-Sep', first: 'Di', last: 'Ng' }]));
  const later = await importGuests(sheet([{ household_id: 'H9', person_id: '1-Sep', first: 'Di', last: 'Ng' }]), origin, { preview: true });
  assert.ok(!later.problems.some((x) => /reads as a date/.test(x)));
});

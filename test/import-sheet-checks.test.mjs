// Guards for what the import preview says about a sheet before Apply: names Excel emptied into question marks,
// a household's details typed two ways, contacts nobody can reach, new households marked uninvited, and a
// household that stays removed keeping its name. Also the Replies page check before removing a shared-password
// reply, the caterer's list order, and the shared form's count errors. Each fails if the host could miss it.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { importGuests, guestListSheet, removeHousehold, summary, revivedBy } = await import('../src/lib/admin.ts');
const { saveHouseholdReply, saveOpenReply } = await import('../src/lib/rsvp.ts');
const { readSheet } = await import('../src/lib/sheet.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');

const slugs = config.events.map((e) => e.slug);
const cols = ['household_id', 'person_id', 'household_name', 'first', 'last', 'email', 'phone', 'group', 'status', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))];
const head = cols.join(',');
const row = (hid, pid, first, last, more = {}) => cols.map((c) => more[c] ?? { household_id: hid, person_id: pid, first, last, status: 'invited', plus_ones_allowed: '0' }[c] ?? (slugs.some((s) => s.replace(/-/g, '_') === c) ? 'Y' : '')).join(',');
const sheet = (...rows) => [head, ...rows].join('\n');
const origin = 'https://x.test';
/** What Excel's "CSV (Comma delimited)" keeps of a name: letters outside Western European ones become "?". */
const asAnsi = (text) => [...text].map((c) => (c.charCodeAt(0) < 0x100 ? c : '?')).join('');
const fresh = async () => { globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' }; await ensureSchema(); };
const preview = (csv) => importGuests(csv, origin, { preview: true });
const apply = async (csv) => importGuests(csv, origin, { expectPlan: (await preview(csv)).plan });
const questionMarks = (p) => p.blockers.some((b) => /made of question marks/.test(b));

test('a first import saved as CSV (Comma delimited) with names in another alphabet stops before saving "??? ???"', async () => {
  await fresh();
  const csv = asAnsi(sheet(row('H1', 'H1-1', 'דנה', 'כהן', { household_name: 'משפחת כהן' }), row('H1', 'H1-2', 'יוסי', 'כהן'), row('H2', 'H2-1', 'Sam', 'Lee')));
  const p = await preview(csv);
  assert.ok(questionMarks(p), p.blockers.join('\n'));
  assert.match(p.blockers.find((b) => /question marks/.test(b)), /^Rows 2 and 3 have names/);
  assert.equal((await importGuests(csv, origin, {})).previewOnly, true);
  assert.equal((await db().prepare('SELECT COUNT(*) AS n FROM households').first()).n, 0);
});

test('a guest in another alphabet added to a downloaded sheet saved as CSV (Comma delimited) stops the import', async () => {
  await fresh();
  await apply(sheet(row('H2', 'H2-1', 'Sam', 'Lee')));
  assert.ok(questionMarks(await preview(asAnsi(sheet(row('H2', 'H2-1', 'Sam', 'Lee'), row('H3', 'H3-1', 'דנה', 'כהן'))))));
  // A one-letter family name, as many Chinese names have, comes back as a lone "?".
  assert.ok(questionMarks(await preview(asAnsi(sheet(row('H2', 'H2-1', 'Sam', 'Lee'), row('H4', 'H4-1', 'Mei', '王'))))));
  // A typed household_name over Latin names is caught too.
  assert.ok(questionMarks(await preview(asAnsi(sheet(row('H2', 'H2-1', 'Sam', 'Lee', { household_name: 'משפחת לי' }))))));
  // Ordinary punctuation is not a question mark name.
  assert.equal(questionMarks(await preview(sheet(row('H2', 'H2-1', 'Sam', 'Lee'), row('H5', 'H5-1', 'Jo', 'O’Neil-Smith')))), false);
});

test('a household’s details typed two ways are named, and the downloaded sheet shows none', async () => {
  await fresh();
  const two = await preview(sheet(row('H1', 'H1-1', 'Jo', 'Vale', { email: 'old@example.com' }), row('H1', 'H1-2', 'Cy', 'Vale', { email: 'new@example.com' })));
  assert.ok(two.problems.some((x) => /H1 has the email “old@example.com” on row 2 and “new@example.com” on row 3/.test(x)), two.problems.join('\n'));
  const names = await preview(sheet(row('H1', 'H1-1', 'Jo', 'Vale', { household_name: 'The Vales' }), row('H1', 'H1-2', 'Cy', 'Vale', { household_name: 'Vale family' })));
  assert.ok(names.problems.some((x) => /household_name “The Vales” on row 2 and “Vale family” on row 3/.test(x)), names.problems.join('\n'));
  // The same number written two ways is one number.
  const phones = await preview(sheet(row('H1', 'H1-1', 'Jo', 'Vale', { phone: '555-0100' }), row('H1', 'H1-2', 'Cy', 'Vale', { phone: '(555) 0100' })));
  assert.equal(phones.problems.some((x) => /two|on row 2 and/.test(x)), false, phones.problems.join('\n'));

  await apply(sheet(row('H1', 'H1-1', 'Jo', 'Vale', { email: 'old@example.com', household_name: 'The Vales' }), row('H1', 'H1-2', 'Cy', 'Vale')));
  const edited = await preview(sheet(row('H1', 'H1-1', 'Jo', 'Vale', { email: 'old@example.com' }), row('H1', 'H1-2', 'Cy', 'Vale', { email: 'cy@example.com' })));
  assert.ok(edited.problems.some((x) => /cy@example.com/.test(x)), 'an email typed on the second row is named, not dropped');
  const again = await preview(await guestListSheet());
  assert.equal(again.problems.some((x) => /on row \d+ and/.test(x)), false, again.problems.join('\n'));
});

test('one person listed twice in a household under two person_ids is named', async () => {
  await fresh();
  const p = await preview(sheet(row('H1', 'H1-1', 'Jo', 'Vale'), row('H1', 'H1-2', 'Jo', 'Vale')));
  assert.ok(p.problems.some((x) => /Rows 2 and 3 both list Jo Vale in household H1, with the person_ids H1-1 and H1-2/.test(x)), p.problems.join('\n'));
});

test('an email or phone number the reply form wouldn’t take is named in the preview', async () => {
  await fresh();
  const p = await preview(sheet(row('H1', 'H1-1', 'Bo', 'Lee', { email: 'bo@@example.com' }), row('H2', 'H2-1', 'Ada', 'Kim', { email: 'ada@example' }), row('H3', 'H3-1', 'Cy', 'Ng', { phone: '555-01' }), row('H4', 'H4-1', 'Di', 'Ok', { email: 'di@example.com', phone: '+1 555-0100' })));
  const line = p.problems.find((x) => /incomplete/.test(x)) ?? '';
  for (const bad of ['bo@@example.com', 'ada@example', '555-01']) assert.ok(line.includes(bad), `${bad} in: ${line}`);
  assert.equal(line.includes('di@example.com'), false);
  assert.deepEqual(p.blockers, []);
});

test('a new household marked uninvited is listed on its own, not as a new household', async () => {
  await fresh();
  const p = await preview(sheet(row('H1', 'H1-1', 'Bo', 'Lee'), row('H2', 'H2-1', 'Cato', 'Drummond', { status: 'uninvited' })));
  assert.deepEqual([p.added, p.addedNames, p.addedUninvited, p.newLinks], [1, ['Bo Lee'], ['Cato Drummond'], 1]);
});

test('a household removed after someone left it on their own keeps the name made from who stayed', async () => {
  await fresh();
  await apply(sheet(row('H1', 'H1-1', 'Rowan', 'Vale'), row('H1', 'H1-2', 'Casey', 'Vale'), row('H2', 'H2-1', 'Sam', 'Lee')));
  await apply(sheet(row('H1', 'H1-1', 'Rowan', 'Vale', { status: 'uninvited' }), row('H1', 'H1-2', 'Casey', 'Vale'), row('H2', 'H2-1', 'Sam', 'Lee')));
  await removeHousehold('H1');
  const name = async () => (await db().prepare("SELECT name FROM households WHERE id = 'H1'").first()).name;
  assert.equal(await name(), 'Casey Vale');
  // The download leaves the made name blank, and importing it twice changes nothing.
  for (let i = 0; i < 2; i++) {
    const down = await guestListSheet();
    assert.deepEqual(readSheet(down).rows.filter((r) => r.cells.household_id === 'H1').map((r) => r.cells.household_name), ['', '']);
    const p = await preview(down);
    assert.deepEqual([p.detailChanges, p.blockers], [[], []]);
    await importGuests(down, origin, { expectPlan: p.plan });
    assert.equal(await name(), 'Casey Vale');
  }
  // Brought back with both invited, the name follows both of them, and Rowan is named as coming back.
  const back = (await guestListSheet()).replace(/^(H1,.*),uninvited\r?$/gm, '$1,invited');
  const p = await preview(back);
  assert.ok(p.detailChanges.some((c) => c.id === 'H1' && c.changes.some((x) => /to “Rowan and Casey Vale”/.test(x))), JSON.stringify(p.detailChanges));
  assert.ok(p.addedPeople.some((x) => x.id === 'H1-1'));
  await importGuests(back, origin, { expectPlan: p.plan });
  assert.equal(await name(), 'Rowan and Casey Vale');
});

test('removing a guest’s newest shared-password reply names the older one that counts again', async () => {
  const at = (s, t) => db().prepare('UPDATE open_replies SET created_at = ? WHERE adults = ?').bind(t, s).run();
  await fresh();
  const f = (attending, adults) => {
    const x = new FormData();
    x.set('name', 'Pat Lee'); x.set('email', 'pat@example.com'); x.set('attending', attending); x.set('adults', String(adults)); x.set('children', '0');
    return x;
  };
  await saveOpenReply(f('yes', 4));
  await at(4, '2026-01-01 10:00:00');
  await saveOpenReply(f('no', 0));
  const { open } = await summary();
  const newest = open.find((o) => o.latest);
  assert.deepEqual(revivedBy(open, new Set([newest.id])).map((o) => o.adults), [4]);
  // Removing the older one, or both, brings nothing back.
  assert.deepEqual(revivedBy(open, new Set([open.find((o) => !o.latest).id])), []);
  assert.deepEqual(revivedBy(open, new Set(open.map((o) => o.id))), []);
});

test('a named guest sorts right after the person who brings them in the event list', async () => {
  await fresh();
  await apply(sheet(row('H1', 'H1-1', 'Seren', 'Zimmer', { plus_ones_allowed: '1' }), row('H2', 'H2-1', 'Ada', 'Moss')));
  const v = await loadHousehold('H1');
  const f = new FormData();
  f.set('rev', v.household.rev ?? ''); f.set('by', 'H1-1');
  for (const s of slugs) f.set(`a:H1-1:${s}`, 'yes');
  f.set('bring:H1-1:1', 'yes'); f.set('plus:H1-1:1', 'Robin');
  await saveHouseholdReply(v.household, v.people, v.invitations, f);
  const rows = readSheet(await (await exportCsv({ params: { kind: slugs[0] } })).text()).rows.map((r) => r.cells.first);
  assert.deepEqual(rows.filter((x) => ['Ada', 'Seren', 'Robin'].includes(x)), ['Ada', 'Seren', 'Robin']);
});

test('on the shared form, only the count that isn’t a whole number is marked', async () => {
  await fresh();
  const f = new FormData();
  f.set('name', 'Pat Example'); f.set('email', 'pat@example.com'); f.set('attending', 'yes'); f.set('adults', '1.5'); f.set('children', '0');
  const r = await saveOpenReply(f);
  assert.deepEqual([r.missing, r.invalid], [['a whole number for how many are coming'], ['adults']]);
});

test('an event column with nothing the site reads as Y or N stops the import', async () => {
  await fresh();
  const ticks = sheet(row('H1', 'H1-1', 'Ann', 'Lee', { [slugs[0].replace(/-/g, '_')]: '✓' }), row('H2', 'H2-1', 'Bo', 'Kim', { [slugs[0].replace(/-/g, '_')]: '' }));
  const p = await preview(ticks);
  assert.ok(p.blockers.some((b) => b.includes(`The ${slugs[0].replace(/-/g, '_')} column has nothing the site reads as Y or N, like “✓”`)), p.blockers.join('\n'));
  // A column that says N for everyone is a choice, not a mistake.
  const none = sheet(row('H1', 'H1-1', 'Ann', 'Lee', { [slugs[0].replace(/-/g, '_')]: 'N' }));
  assert.ok(!(await preview(none)).blockers.some((b) => /reads as Y or N/.test(b)));
});

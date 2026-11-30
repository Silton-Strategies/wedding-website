// Guards for cells a host's sheet can hold by mistake, and for what an import says when it saves nothing: a
// cell longer than the guest forms take, a line break inside a quoted name, two emails or phone numbers typed
// into one cell, a sheet with no guest rows, an Apply refused at its first write, and a household too big for
// one list of values in a D1 statement. Each runs the site's own code on the local stand-in for D1, and fails
// if the problem comes back.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply, MAX } = await import('../src/lib/rsvp.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { readSheet, CELL_LIMITS, phonesIn, emailsIn } = await import('../src/lib/sheet.ts');

const slugs = config.events.map((e) => e.slug);
const origin = 'https://x.test';
const head = ['household_id', 'person_id', 'first', 'last', 'household_name', 'email', 'phone', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const row = (hid, pid, first, { last = 'Tester', name = '', email = '', phone = '' } = {}) =>
  [hid, pid, first, last, name, email, phone, ...slugs.map(() => 'Y')].join(',');
const sheet = (...rows) => [head, ...rows].join('\n');
const one = async (sql, ...args) => ({ ...(await db().prepare(sql).bind(...args).first()) });

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
async function apply(csv) {
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.blockers, []);
  return { preview, applied: await importGuests(csv, origin, { expectPlan: preview.plan }) };
}
/** Runs `step` once, just before the first batch whose statements match `sql`. */
function before(sql, step) {
  const DB = globalThis.testEnv.DB;
  const batch = DB.batch.bind(DB);
  let done = false;
  DB.batch = async (stmts) => {
    if (!done && stmts.some((s) => sql.test(s.sql))) {
      done = true;
      await step();
    }
    return batch(stmts);
  };
}

test('the sheet keeps names and contacts to the lengths the guest forms take', () => {
  assert.equal(CELL_LIMITS.first, MAX.guestName);
  assert.equal(CELL_LIMITS.last, MAX.guestName);
  assert.equal(CELL_LIMITS.household_name, MAX.name);
  assert.equal(CELL_LIMITS.email, MAX.email);
  assert.equal(CELL_LIMITS.phone, MAX.phone);
});

test('a cell longer than the guest forms take is cut, and the preview names its row', async () => {
  await site();
  const csv = sheet(row('H1', 'H1-1', 'Ann', { name: 'N'.repeat(5000), last: 'L'.repeat(3000) }), row('H2', 'H2-1', 'Bo'));
  const { preview } = await apply(csv);
  const said = preview.problems.find((p) => /Only the start of each was kept/.test(p));
  assert.ok(said, 'the preview says some cells were too long');
  assert.match(said, /Row 2 has a household_name longer than the 120 characters the site keeps\./);
  assert.match(said, /Row 2 has a last longer than the 80 characters the site keeps\./);
  assert.equal((await one("SELECT length(name) AS n FROM households WHERE id = 'H1'")).n, 120);
  assert.equal((await one("SELECT length(last) AS n FROM people WHERE id = 'H1-1'")).n, 80);
  // The same sheet again changes nothing.
  const again = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(again.detailChanges, []);
  assert.deepEqual(again.renames, []);
});

test('a line break or a run of spaces inside a quoted name becomes one space', async () => {
  const { rows } = readSheet(`household_id,first,last,household_name,email\nH1,"Multi\nLine","  Lee   Park ","The\r\nLees","a@example.com"\n`);
  assert.deepEqual([rows[0].cells.first, rows[0].cells.last, rows[0].cells.household_name], ['Multi Line', 'Lee Park', 'The Lees']);
  await site();
  await apply(sheet(row('H1', 'H1-1', '"Multi\nLine"'), row('H1', 'H1-2', 'Bo')));
  assert.equal((await one("SELECT first FROM people WHERE id = 'H1-1'")).first, 'Multi Line');
  assert.doesNotMatch((await one("SELECT name FROM households WHERE id = 'H1'")).name, /\n/);
});

test('two emails or two phone numbers in one cell keep the first, and the preview says one of each per household', async () => {
  assert.deepEqual(emailsIn('lin@example.org; kai@example.org'), ['lin@example.org', 'kai@example.org']);
  assert.deepEqual(emailsIn('Lin <lin@example.org>'), ['lin@example.org']);
  assert.deepEqual(phonesIn('555-201-0003 / 555-201-0004'), ['555-201-0003', '555-201-0004']);
  assert.deepEqual(phonesIn('555-201-0003 or 555-201-0004'), ['555-201-0003', '555-201-0004']);
  // A number with an extension, or written with a slash after its area code, stays one number.
  assert.equal(phonesIn('555-201-0003, ext. 12').length, 1);
  assert.equal(phonesIn('555/555-0100').length, 1);

  await site();
  const { preview } = await apply(sheet(
    row('H1', 'H1-1', 'Lin', { email: '"lin@example.org; kai@example.org"', phone: '555-201-0003 / 555-201-0004' }),
    row('H2', 'H2-1', 'Bo', { email: 'bo@example.org', phone: '"555-201-0005, ext. 12"' }),
  ));
  assert.ok(preview.problems.some((p) => /^Row 2 has two email addresses in the email cell/.test(p) && /one email and one phone number for each household/.test(p) && /notes column/.test(p)));
  assert.ok(preview.problems.some((p) => /^Row 2 has two phone numbers in the phone cell/.test(p)));
  assert.ok(!preview.problems.some((p) => /incomplete/.test(p)), 'the first address isn’t called incomplete');
  const h1 = await one("SELECT email, phone FROM households WHERE id = 'H1'");
  assert.deepEqual(h1, { email: 'lin@example.org', phone: '555-201-0003' }, 'two numbers are never joined into one');
  assert.equal((await one("SELECT phone FROM households WHERE id = 'H2'")).phone, '555-201-0005, ext. 12');
});

test('a sheet with no guest rows stops with a clear message instead of looking like a good import', async () => {
  await site();
  for (const csv of [head, `${head}\n\n,,,\n`, 'this is not a guest list']) {
    const r = await importGuests(csv, origin, { preview: true });
    assert.ok(r.blockers.some((b) => /This sheet has no guest rows/.test(b)), `stops for ${JSON.stringify(csv.slice(0, 20))}`);
    const applied = await importGuests(csv, origin, { expectPlan: r.plan });
    assert.equal(applied.previewOnly, true, 'nothing is applied');
  }
});

test('an Apply refused at its first write says nothing from it was saved', async () => {
  await site();
  await apply(sheet(row('H1', 'H1-1', 'Ann'), row('H2', 'H2-1', 'Bo')));
  const sheetA = sheet(row('H1', 'H1-1', 'Ann', { email: 'ann@example.com' }));
  const sheetB = sheet(row('H1', 'H1-1', 'Ann'), row('H1', 'H1-3', 'Cy'));
  const previewA = await importGuests(sheetA, origin, { preview: true });
  const previewB = await importGuests(sheetB, origin, { preview: true });
  before(/INSERT INTO households|UPDATE households/, () => importGuests(sheetB, origin, { expectPlan: previewB.plan, token: 'b' }));
  const resultA = await importGuests(sheetA, origin, { expectPlan: previewA.plan, token: 'a' });
  assert.match(resultA.problems[0], /guest list changed while this import was saving, from another tab or by someone else signed in as admin, so nothing from this import was saved\./);
  assert.equal(resultA.nothingSaved, true);
  assert.notEqual((await one("SELECT email FROM households WHERE id = 'H1'")).email, 'ann@example.com', 'A’s email wasn’t saved');
});

test('a note saved during an Apply by any of more than 100 people leaving a household is cleared', async () => {
  await site();
  const everyone = Array.from({ length: 110 }, (_, i) => row('H1', `H1-${String(i + 1).padStart(3, '0')}`, `P${i + 1}`));
  await apply(sheet(...everyone));
  // The first person answers, then everyone but the last ten leaves, and the 100th saves a note meanwhile.
  const save = async (by, note) => {
    const h = await loadHousehold('H1');
    const f = new FormData();
    f.set('rev', h.household.rev ?? '');
    f.set('by', by);
    for (const p of h.people.filter((x) => !x.plus_one_of)) for (const s of slugs) f.set(`a:${p.id}:${s}`, 'yes');
    f.set('note', note);
    assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, f)).missing, []);
  };
  await save('H1-001', 'First note');
  const staying = sheet(...everyone.slice(100));
  const preview = await importGuests(staying, origin, { preview: true });
  before(/SET note = NULL/, () => save('H1-100', 'A note from someone leaving'));
  const r = await importGuests(staying, origin, { expectPlan: preview.plan });
  assert.equal(r.stopped, undefined);
  assert.deepEqual(await one("SELECT note, changed_by_id FROM households WHERE id = 'H1'"), { note: null, changed_by_id: null });
});

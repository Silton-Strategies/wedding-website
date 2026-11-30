// Guards for what an Apply does when guests or a co-host act while it saves, and for the credit and ages it
// keeps. A note saved meanwhile by someone the sheet takes off is cleared, and one saved by someone who stays
// is kept and isn't reported as cleared. An Erase that lands mid-Apply is never undone by it. A family's note
// stays the family's when the numbered place that answered goes. A family grown with children left empty
// downloads and imports back unchanged. Each runs the site's own code on the local stand-in for D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema, db, loadHousehold } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, deleteHousehold, guestListSheet } = await import('../src/lib/admin.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const all = slugs.map(() => 'Y');
const origin = 'https://x.test';
const head = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'family_size', 'children', 'email', ...slugs.map(col)].join(',');
const person = (hid, pid, first, email = '') => [hid, pid, first, 'Tester', 'adult', '', '', email, ...all].join(',');
const family = (hid, size, children) => [hid, '', '', 'Okafor', 'adult', size, children, '', ...all].join(',');
const sheet = (...rows) => [head, ...rows].join('\n');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}
const one = async (sql, ...args) => ({ ...(await db().prepare(sql).bind(...args).first()) });

/** Saves a whole reply for a household listed by name, everyone saying yes, as `by`, with `note`. */
async function reply(hid, by, note) {
  const h = await loadHousehold(hid);
  const f = new FormData();
  f.set('rev', h.household.rev ?? '');
  if (by) f.set('by', by);
  if (h.household.headcount) for (const s of slugs) f.set(`n:${s}`, '1');
  else for (const p of h.people.filter((x) => !x.plus_one_of)) for (const s of slugs) f.set(`a:${p.id}:${s}`, 'yes');
  if (note) f.set('note', note);
  const r = await saveHouseholdReply(h.household, h.people, h.invitations, f);
  assert.deepEqual(r.missing, []);
}

/** Runs `step` once, just before the Apply's first write that matches `sql`, as if it happened at that moment. */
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

const three = sheet(person('H1', 'H1-1', 'Ann'), person('H1', 'H1-2', 'Bo'), person('H1', 'H1-3', 'Cy'));
const two = sheet(person('H1', 'H1-1', 'Ann'), person('H1', 'H1-2', 'Bo'));

test('a note saved during an Apply by someone the sheet takes off is cleared too', async () => {
  await site();
  await importGuests(three, origin);
  await reply('H1', 'H1-3', 'Cy’s first note');
  before(/SET note = NULL/, () => reply('H1', 'H1-3', 'Cy’s newer note'));
  const done = await importGuests(two, origin);
  assert.deepEqual(done.clearedNotes.map((c) => c.id), ['H1']);
  assert.deepEqual(await one("SELECT note, changed_by_id, needs_reconfirm FROM households WHERE id = 'H1'"), { note: null, changed_by_id: null, needs_reconfirm: 1 });
});

test('a note saved during an Apply by someone who stays is kept, and not reported as cleared', async () => {
  await site();
  await importGuests(three, origin);
  await reply('H1', 'H1-3', 'Cy’s note');
  before(/SET note = NULL/, () => reply('H1', 'H1-1', 'Ann’s note'));
  const done = await importGuests(two, origin);
  assert.deepEqual(done.clearedNotes, []);
  assert.ok(done.lostPeople.every((h) => !h.noteCleared));
  assert.equal((await one("SELECT note FROM households WHERE id = 'H1'")).note, 'Ann’s note');
});

test('a household erased while an Apply saves stays erased, and the host is told to import again', async () => {
  await site();
  await importGuests(sheet(person('A', 'A-1', 'Ann'), person('B', 'B-1', 'Bo')), origin);
  before(/INSERT INTO households/, () => deleteHousehold('A'));
  const done = await importGuests(sheet(person('A', 'A-1', 'Ann', 'ann@example.com'), person('B', 'B-1', 'Bo', 'bo@example.com')), origin);
  assert.match(done.problems[0], /A household or a person was erased while this import was saving/);
  assert.equal((await db().prepare("SELECT COUNT(*) AS n FROM households WHERE id = 'A'").first()).n, 0);
  assert.equal((await db().prepare("SELECT COUNT(*) AS n FROM people WHERE household_id = 'A'").first()).n, 0);
});

test('a family listed by size keeps its note when the place that answered goes, without crediting that place', async () => {
  await site();
  await importGuests(three, origin);
  await reply('H1', 'H1-3', 'We need a high chair');
  await importGuests(sheet(family('H1', 3, 0)), origin);
  assert.equal((await one("SELECT changed_by_id FROM households WHERE id = 'H1'")).changed_by_id, 'H1-3');
  await importGuests(sheet(family('H1', 2, 0)), origin);
  assert.deepEqual(await one("SELECT note, changed_by, changed_by_id FROM households WHERE id = 'H1'"), { note: 'We need a high chair', changed_by: null, changed_by_id: null });
});

test('a family grown with children left empty downloads and imports back unchanged', async () => {
  await site();
  await importGuests(sheet(family('F1', 4, 2)), origin);
  await reply('F1', '', '');
  await importGuests(sheet(family('F1', 5, '')), origin);
  const kids = async () => (await db().prepare("SELECT id FROM people WHERE household_id = 'F1' AND status = 'invited' AND is_child = 1 ORDER BY id").all()).results.map((r) => r.id);
  // The children stay the last places, as the download's children count says.
  assert.deepEqual(await kids(), ['F1-4', 'F1-5']);
  const again = await importGuests(await guestListSheet(), origin, { preview: true });
  assert.deepEqual(again.recounted, []);
  assert.deepEqual(again.detailChanges, []);
  await importGuests(await guestListSheet(), origin);
  assert.deepEqual(await kids(), ['F1-4', 'F1-5']);
});

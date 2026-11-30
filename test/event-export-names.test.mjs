// Guards for the caterer's list of one event. A shared-password guest, and a guest someone brings, are named
// in one box, so the name goes whole under first, as typed, and is never split into a wrong last name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema } = await import('../src/lib/db.ts');
const { saveOpenReply } = await import('../src/lib/rsvp.ts');
const { readSheet } = await import('../src/lib/sheet.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const openEvent = config.events.find((e) => e.public && e.openRsvp);

test('a shared-password reply goes in the event list with its whole name under first', { skip: !openEvent && 'this config takes no shared-password replies' }, async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const f = new FormData();
  f.set('name', 'Casey Example'); f.set('email', 'casey@example.com'); f.set('attending', 'yes'); f.set('adults', '1');
  assert.equal((await saveOpenReply(f)).created, true);
  const rows = readSheet(await (await exportCsv({ params: { kind: openEvent.slug } })).text()).rows.map((r) => r.cells);
  const casey = rows.find((r) => r.first === 'Casey Example');
  assert.ok(casey, 'the reply is in the list');
  assert.equal(casey.last, '');
});

test('a guest someone brings keeps the name as typed under first, and one saved split in two still reads the same', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const { importGuests } = await import('../src/lib/admin.ts');
  const { loadHousehold, db } = await import('../src/lib/db.ts');
  const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
  const slugs = config.events.map((e) => e.slug);
  const head = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
  await importGuests([head, ['H1', 'H1-1', 'Pat', 'Tester', 'adult', '1', ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const h = await loadHousehold('H1');
  const form = (rev) => {
    const f = new FormData();
    f.set('rev', rev); f.set('by', 'H1-1'); f.set('bring:H1-1:1', 'yes'); f.set('plus:H1-1:1', ' Kim   Min-jun ');
    for (const s of slugs) f.set(`a:H1-1:${s}`, 'yes');
    return f;
  };
  assert.deepEqual((await saveHouseholdReply(h.household, h.people, h.invitations, form(h.household.rev ?? ''))).missing, []);
  const rows = readSheet(await (await exportCsv({ params: { kind: slugs[0] } })).text()).rows.map((r) => r.cells);
  const kim = rows.find((r) => r.person_id === 'H1-1-g1');
  assert.equal(kim.first, 'Kim Min-jun', 'the name is kept whole, family name first as typed');
  assert.equal(kim.last, '');
  // A reply saved with the name split at the first space reads as the same reply when sent again unchanged.
  await db().prepare("UPDATE people SET first = 'Kim', last = 'Min-jun' WHERE id = 'H1-1-g1'").run();
  const now = await loadHousehold('H1');
  const again = await saveHouseholdReply(now.household, now.people, now.invitations, form('an older version'));
  assert.equal(again.stale, undefined, 'not read as someone else’s change');
});

// Guards for a household's name. A name the host typed, like "The Rivera family", stays through the guest
// list sheet download and an import of it. A name the site made greets only the people still invited, follows
// them when someone moves out of a household the sheet leaves out, and keeps its order when the sheet is
// sorted. The download leaves household_name blank only where the site made the name.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
import { GUEST } from './support/passwords.mjs';

const { experimental_AstroContainer } = await import('astro/container');
const { ensureSchema, db } = await import('../src/lib/db.ts');
const { importGuests, guestListSheet } = await import('../src/lib/admin.ts');
const { readSheet, madeName } = await import('../src/lib/sheet.ts');
const container = await experimental_AstroContainer.create();

const slugs = config.events.map((e) => e.slug);
const yes = slugs.map(() => 'Y');
const origin = 'https://x.test';
const head = ['household_id', 'person_id', 'household_name', 'first', 'last', 'status', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const row = (hid, pid, first, last, { name = '', status = 'invited' } = {}) => [hid, pid, name, first, last, status, ...yes].join(',');
const sheet = (...rows) => [head, ...rows].join('\n');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', GUEST_PASSWORD: GUEST };
  await ensureSchema();
}
async function apply(csv) {
  const preview = await importGuests(csv, origin, { preview: true });
  assert.deepEqual(preview.blockers, []);
  const done = await importGuests(csv, origin, { expectPlan: preview.plan });
  assert.equal(done.refused, undefined);
  return preview;
}
const nameOf = async (id) => (await db().prepare('SELECT name FROM households WHERE id = ?').bind(id).first())?.name;
const downloaded = async (id) => readSheet(await guestListSheet()).rows.filter((r) => r.cells.household_id === id);

test('a name the host typed stays through the download and an import of it, even one that reads like a family name', async () => {
  await site();
  await apply(sheet(
    row('H1', 'H1-1', 'Sam', 'Rivera', { name: 'The Rivera family' }), row('H1', 'H1-2', 'Lee', 'Rivera'), row('H1', 'H1-3', 'Ari', 'Rivera'),
  ));
  assert.equal(await nameOf('H1'), 'The Rivera family');
  const rows = await downloaded('H1');
  assert.ok(rows.every((r) => r.cells.household_name === 'The Rivera family'), 'the typed name is written out to keep');
  const again = await importGuests(await guestListSheet(), origin, { preview: true });
  assert.deepEqual(again.detailChanges, [], 'the download imported back changes nothing');
  // A sheet without the household_name column keeps the typed name too.
  const cols = slugs.map((s) => s.replace(/-/g, '_')).join(',');
  await apply([`household_id,person_id,first,last,${cols}`, ...['H1-1,Sam', 'H1-2,Lee', 'H1-3,Ari'].map((x) => `H1,${x},Rivera,${yes.join(',')}`)].join('\n'));
  assert.equal(await nameOf('H1'), 'The Rivera family');
  assert.ok(!madeName('The Rivera family', [{ id: 'H1-1', first: 'Sam', last: 'Rivera' }, { id: 'H1-2', first: 'Lee', last: 'Rivera' }, { id: 'H1-3', first: 'Ari', last: 'Rivera' }], false));
});

test('someone marked uninvited drops out of the made name, and the home page greets only who is still invited', async () => {
  await site();
  await apply(sheet(row('H1', 'H1-1', 'Rowan', 'Vale'), row('H1', 'H1-2', 'Casey', 'Vale')));
  assert.equal(await nameOf('H1'), 'Rowan and Casey Vale');
  const preview = await apply(sheet(row('H1', 'H1-1', 'Rowan', 'Vale', { status: 'uninvited' }), row('H1', 'H1-2', 'Casey', 'Vale')));
  assert.ok(preview.detailChanges.some((c) => c.id === 'H1' && c.changes.some((x) => x.includes('“Casey Vale”'))), 'the preview shows the greeting change');
  assert.equal(await nameOf('H1'), 'Casey Vale');
  const page = (await import('../src/pages/index.astro')).default;
  const res = await container.renderToResponse(page, {
    request: new Request(`${origin}/`, { headers: { 'cf-connecting-ip': '192.0.2.9' } }),
    locals: { session: { r: 'household', h: 'H1', v: 'x', exp: Date.now() + 3600_000 }, returnTo: '/' },
  });
  const html = (await res.text()).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(html, /Welcome, Casey\b/);
  assert.doesNotMatch(html, /Rowan/);
});

test('the download leaves a made name blank, so it keeps following the people added from that download', async () => {
  await site();
  await apply(sheet(row('H1', 'H1-1', 'Rowan', 'Vale'), row('H1', 'H1-2', 'Casey', 'Vale')));
  await apply(sheet(row('H1', 'H1-2', 'Casey', 'Vale')));
  assert.equal(await nameOf('H1'), 'Casey Vale');
  const rows = await downloaded('H1');
  assert.equal(rows.length, 2, 'the person taken off stays in the download, marked uninvited');
  assert.ok(rows.every((r) => r.cells.household_name === ''), 'the made name isn’t written out as one the host typed');
  // The host starts from the download and adds a baby.
  const columns = readSheet(await guestListSheet()).columns;
  const robin = columns.map((c) => ({ household_id: 'H1', person_id: 'H1-3', first: 'Robin', last: 'Vale', adult_or_child: 'child', plus_ones_allowed: '0', status: 'invited' })[c] ?? (slugs.map((s) => s.replace(/-/g, '_')).includes(c) ? 'Y' : '')).join(',');
  await apply(`${(await guestListSheet()).trim()}\r\n${robin}`);
  assert.equal(await nameOf('H1'), 'Casey and Robin Vale');
});

test('a household the sheet leaves out takes a new made name when someone moves out, and keeps a typed one', async () => {
  await site();
  await apply(sheet(
    row('H1', 'H1-1', 'Rowan', 'Vale'), row('H1', 'H1-2', 'Casey', 'Vale'),
    row('H2', 'H2-1', 'Pat', 'Moss', { name: 'Grandma Pat and family' }), row('H2', 'H2-2', 'Kim', 'Moss'),
  ));
  // Rowan and Kim each move to a household of their own. Only the new households are in this sheet.
  const preview = await apply(sheet(row('H9', 'H1-1', 'Rowan', 'Vale'), row('H8', 'H2-2', 'Kim', 'Moss')));
  assert.ok(preview.detailChanges.some((c) => c.id === 'H1' && c.changes.includes('name from “Rowan and Casey Vale” to “Casey Vale”')));
  assert.ok(!preview.detailChanges.some((c) => c.id === 'H2'), 'a typed name isn’t changed');
  assert.ok(preview.lostPeople.some((h) => h.id === 'H1' && h.name === 'Casey Vale'));
  assert.equal(await nameOf('H1'), 'Casey Vale');
  assert.equal(await nameOf('H2'), 'Grandma Pat and family');
  // The whole list, downloaded and imported back, changes nothing.
  const again = await importGuests(await guestListSheet(), origin, { preview: true });
  assert.deepEqual(again.blockers, []);
  assert.deepEqual(again.detailChanges, []);
});

test('an Apply that stops partway keeps the new name of a household the sheet leaves out', async () => {
  await site();
  await apply(sheet(row('H1', 'H1-1', 'Rowan', 'Vale'), row('H1', 'H1-2', 'Casey', 'Vale')));
  const csv = sheet(row('H9', 'H1-1', 'Rowan', 'Vale'));
  const preview = await importGuests(csv, origin, { preview: true });
  // The Apply fails while it saves, and the same sheet imported again finishes it.
  globalThis.testEnv.DB.failBatchWith = /INSERT INTO people/;
  await importGuests(csv, origin, { expectPlan: preview.plan }).catch(() => {});
  await importGuests(csv, origin);
  assert.equal(await nameOf('H1'), 'Casey Vale');
  assert.equal((await db().prepare("SELECT household_id FROM people WHERE id = 'H1-1'").first()).household_id, 'H9');
});

test('sorting the sheet doesn’t change the order of a made name', async () => {
  await site();
  await apply(sheet(row('H1', 'H1-1', 'Gus', 'Hale'), row('H1', 'H1-2', 'Di', 'Hale'), row('H1', 'H1-10', 'Bo', 'Hale')));
  assert.equal(await nameOf('H1'), 'Gus, Di and Bo Hale');
  const sorted = await importGuests(sheet(row('H1', 'H1-10', 'Bo', 'Hale'), row('H1', 'H1-2', 'Di', 'Hale'), row('H1', 'H1-1', 'Gus', 'Hale')), origin, { preview: true });
  assert.deepEqual(sorted.detailChanges, []);
  // The download, in whatever order the people were saved, imports back without a change.
  await apply(sheet(row('H1', 'H1-10', 'Bo', 'Hale'), row('H1', 'H1-2', 'Di', 'Hale'), row('H1', 'H1-1', 'Gus', 'Hale')));
  assert.equal(await nameOf('H1'), 'Gus, Di and Bo Hale');
  assert.deepEqual((await importGuests(await guestListSheet(), origin, { preview: true })).detailChanges, []);
});

test('the download puts the household’s email and phone on its first invited row', async () => {
  await site();
  const h = 'household_id,person_id,first,last,email,phone,status,' + slugs.map((s) => s.replace(/-/g, '_')).join(',');
  const r = (...cells) => [...cells, ...yes].join(',');
  await apply([h, r('H1', 'H1-1', 'Rowan', 'Vale', 'rv@example.com', '555-0142', 'invited'), r('H1', 'H1-2', 'Casey', 'Vale', '', '', 'invited')].join('\n'));
  await apply([h, r('H1', 'H1-1', 'Rowan', 'Vale', 'rv@example.com', '555-0142', 'uninvited'), r('H1', 'H1-2', 'Casey', 'Vale', '', '', 'invited')].join('\n'));
  const rows = await downloaded('H1');
  const casey = rows.find((x) => x.cells.first === 'Casey');
  assert.equal(casey.cells.email, 'rv@example.com');
  assert.equal(casey.cells.phone, '555-0142');
  // The host tidies the download by deleting the uninvited rows, and imports it.
  const tidy = (await guestListSheet()).split('\r\n').filter((l) => !/,uninvited$/.test(l)).join('\r\n');
  const preview = await apply(tidy);
  assert.deepEqual(preview.detailChanges, []);
  const saved = await db().prepare("SELECT email, phone FROM households WHERE id = 'H1'").first();
  assert.deepEqual({ ...saved }, { email: 'rv@example.com', phone: '555-0142' });
});

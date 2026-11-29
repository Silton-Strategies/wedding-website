// Guards for the caterer's list of one event. A shared-password guest types their name in one box, so it
// goes whole under first, as typed, and the last-name column never holds a whole name to sort or print by.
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

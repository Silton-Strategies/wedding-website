// Guards for the caterer's list of one event. A shared-password reply for a group names only the guest who
// sent it, so each of the others reads as that guest's guest, and no two place cards come out the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema } = await import('../src/lib/db.ts');
const { saveOpenReply } = await import('../src/lib/rsvp.ts');
const { readSheet } = await import('../src/lib/sheet.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');
const openEvent = config.events.find((e) => e.public && e.openRsvp);

test('a shared-password reply for three names the sender once and the others as the sender’s guests', { skip: !openEvent && 'this config takes no shared-password replies' }, async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: 'Casey Walker', email: 'casey@example.com', attending: 'yes', adults: '3' })) f.set(k, v);
  assert.equal((await saveOpenReply(f)).created, true);
  const rows = readSheet(await (await exportCsv({ params: { kind: openEvent.slug } })).text()).rows.map((r) => r.cells).filter((r) => /Casey Walker/.test(r.first));
  assert.deepEqual(rows.map((r) => r.first), ['Casey Walker', 'Casey Walker’s guest', 'Casey Walker’s guest']);
  assert.deepEqual(rows.map((r) => /\((\d) of 3\)$/.exec(r.household)?.[1]), ['1', '2', '3']);
});

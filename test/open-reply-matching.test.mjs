// Guards for which shared-password replies count: a guest who changes their reply with the same phone
// number written another way is counted once, and short numbers that many families could give never make
// one family's reply replace another's. Runs the site's own code on the local stand-in for D1.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

register('./support/astro-hooks.mjs', import.meta.url);
const { ensureSchema } = await import('../src/lib/db.ts');
const { saveOpenReply } = await import('../src/lib/rsvp.ts');
const { summary } = await import('../src/lib/admin.ts');
const { markLatest } = await import('../src/lib/sheet.ts');

async function send(fields) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  const r = await saveOpenReply(f);
  assert.equal(r.created, true);
}

test('a changed reply with the same phone written another way replaces the earlier one', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await send({ name: 'Pat Lee', phone: '404-555-0100', attending: 'yes', adults: '4' });
  await send({ name: 'Pat Lee', phone: '+1 (404) 555-0100', attending: 'no' });
  const s = await summary();
  assert.equal(s.openCount.yesAdults, 0, 'the old yes for 4 stops counting once Pat says no');
  assert.equal(s.openCount.no, 1);
  assert.equal(s.open.filter((o) => o.latest).length, 1);
});

test('the same phone with or without a country code is one guest, and short numbers match nobody', () => {
  const rows = markLatest([
    { name: 'Pat Lee', email: null, phone: '+1 (404) 555-0100' },
    { name: 'Pat Lee', email: null, phone: '404.555.0100' },
    { name: 'Kim family', email: null, phone: '0' },
    { name: 'Ray family', email: null, phone: '0' },
    { name: 'Ito family', email: null, phone: '555-0100' },
    { name: 'Oda family', email: null, phone: '555-0100' },
  ]);
  assert.deepEqual(rows.map((r) => r.latest), [1, 0, 1, 1, 1, 1]);
  assert.equal(rows[1].replacedBy?.name, 'Pat Lee');
});

// Guards for phone numbers in the downloads a host keeps or hands on. Excel reads a phone made only of digits
// as a number, so 07700900123 opens as 7700900123 and 447700900123 as 4.477E+11. Every download marks
// such a phone as text, as the guest list sheet does. Fails if a download writes one bare again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema } = await import('../src/lib/db.ts');
const { importGuests } = await import('../src/lib/admin.ts');
const { saveOpenReply } = await import('../src/lib/rsvp.ts');
const { GET: exportCsv } = await import('../src/pages/admin/export/[kind].csv.ts');

const slugs = config.events.map((e) => e.slug);
const openEvent = config.events.find((e) => e.public && e.openRsvp);
const download = async (kind) => (await exportCsv({ params: { kind } })).text();

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}

test('households.csv keeps a digits-only phone as text', async () => {
  await site();
  const head = ['household_id', 'person_id', 'first', 'last', 'phone', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
  await importGuests([head, ['H1', 'H1-1', 'Pat', 'Tester', '07700900123', ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  assert.match(await download('households'), /,'07700900123,/);
});

test('open.csv keeps a digits-only phone as text', { skip: !openEvent && 'this config takes no shared-password replies' }, async () => {
  await site();
  const f = new FormData();
  f.set('name', 'Casey Example'); f.set('phone', '447700900123'); f.set('attending', 'yes'); f.set('adults', '1');
  assert.equal((await saveOpenReply(f)).created, true);
  assert.match(await download('open'), /,'447700900123,/);
});

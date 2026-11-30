// Guards for Erase and a guest who replied with the shared password more than once. A newer reply from the
// same sign-in under the same name shortened, with only a short phone number, is the one the Replies page counts, so
// Erase offers it with the older one that has the household's email. Fails if Erase leaves the counted one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema } = await import('../src/lib/db.ts');
const { saveOpenReply } = await import('../src/lib/rsvp.ts');
const { importGuests, openRepliesOf } = await import('../src/lib/admin.ts');

const slugs = config.events.map((e) => e.slug);
const head = ['household_id', 'person_id', 'first', 'last', 'email', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');

test('Erase offers a newer reply that counts in place of one with the household’s email', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  await importGuests([head, ['H1', 'H1-1', 'Zebulon', 'Example', 'zeb@example.com', ...slugs.map(() => 'Y')].join(',')].join('\n'), 'https://x.test');
  const send = async (fields) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ attending: 'yes', adults: '1', ...fields })) f.set(k, v);
    assert.equal((await saveOpenReply(f, true, 'one-sign-in')).created, true);
  };
  await send({ name: 'Zebulon Example', email: 'zeb@example.com' });
  await send({ name: 'Zeb Example', phone: '555-0142' });
  await send({ name: 'Someone Else', email: 'else@example.com' });
  assert.deepEqual((await openRepliesOf('H1')).map((o) => o.name), ['Zebulon Example', 'Zeb Example']);
});

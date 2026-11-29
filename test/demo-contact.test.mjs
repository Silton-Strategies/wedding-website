// The public demo should show where guests are told how to reach the hosts. This fails if the demo
// seed stops saving its made-up contact, or saves anything but an example address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';

const { ensureSchema, getSetting } = await import('../src/lib/db.ts');
const { readContact } = await import('../src/lib/contact.ts');

test('the demo seed saves a made-up way to reach the hosts, with an email link', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'true' };
  await ensureSchema();
  assert.equal(await getSetting('contact'), 'hosts@example.com');
  assert.deepEqual(await readContact(), { text: 'hosts@example.com', href: 'mailto:hosts@example.com' });
});

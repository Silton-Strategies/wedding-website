// Demo mode should show where guests are told how to reach the hosts. This fails if the demo
// seed stops saving its made-up contact, or saves anything but an example address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import { DEMO_SKIP } from './support/sample-shape.mjs';

const { ensureSchema, getSetting } = await import('../src/lib/db.ts');
const { readContact } = await import('../src/lib/contact.ts');

// The demo adds its made-up guests and contact only for the sample's events (src/demo/seed.ts).
test('the demo seed saves a made-up way to reach the hosts, with an email link', { skip: DEMO_SKIP }, async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'true' };
  await ensureSchema();
  assert.equal(await getSetting('contact'), 'hosts@example.com');
  assert.deepEqual(await readContact(), { text: 'hosts@example.com', href: 'mailto:hosts@example.com' });
});

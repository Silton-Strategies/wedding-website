// Guards for Erase when the household also replied with the shared password. Those replies hold the guest's
// name, contacts and accommodations, so Erase offers to delete them with the household, and deletes only
// the ones it showed. Fails if they are left behind once the host chose to delete them, or if someone
// else's reply goes with them. Runs the site's own code on the local stand-in for D1.
import './support/astro-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

const { ensureSchema } = await import('../src/lib/db.ts');
const { saveOpenReply } = await import('../src/lib/rsvp.ts');
const { importGuests, deleteHousehold, openRepliesOf, householdMark } = await import('../src/lib/admin.ts');
const { experimental_AstroContainer } = await import('astro/container');
const container = await experimental_AstroContainer.create();
const guestListPage = (await import('../src/pages/admin/guest-list.astro')).default;
const admin = { r: 'admin', v: 'x', exp: Date.now() + 3600_000 };
async function render(form) {
  const init = { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(Object.entries(form)) };
  const res = await container.renderToResponse(guestListPage, { request: new Request('https://x.test/admin/guest-list/', init), locals: { session: admin, returnTo: '/admin/guest-list/' } });
  return (await res.text()).replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ');
}

const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'first', 'last', 'email', 'phone', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const names = () => globalThis.testEnv.DB.sqlite.prepare('SELECT name FROM open_replies ORDER BY name').all().map((r) => r.name);

async function reply(fields) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ attending: 'yes', adults: '1', ...fields })) f.set(k, v);
  assert.equal((await saveOpenReply(f)).created, true);
}

test('Erase deletes the shared-password replies with the household’s email or phone, when the host chooses', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const csv = [header, ['H1', 'H1-1', 'Pat', 'Lee', 'pat@example.com', '+1 555-555-0100', ...slugs.map(() => 'Y')].join(',')].join('\n');
  await importGuests(csv, 'https://x.test');
  await reply({ name: 'Pat Lee', email: 'PAT@example.com', access_detail: 'A nut allergy' });
  await reply({ name: 'Pat and Sam Lee', phone: '(555) 555-0100' });
  await reply({ name: 'Robin Shaw', email: 'robin@example.com', phone: '(299) 555-0100' });

  const shown = await openRepliesOf('H1');
  assert.deepEqual(shown.map((o) => o.name).sort(), ['Pat Lee', 'Pat and Sam Lee']);
  await deleteHousehold('H1', shown.map((o) => o.id));
  assert.deepEqual(names(), ['Robin Shaw'], 'only the household’s own replies are deleted');
});

test('Erase leaves the shared-password replies when the host doesn’t choose to delete them', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const csv = [header, ['H1', 'H1-1', 'Pat', 'Lee', 'pat@example.com', '', ...slugs.map(() => 'Y')].join(',')].join('\n');
  await importGuests(csv, 'https://x.test');
  await reply({ name: 'Pat Lee', email: 'pat@example.com' });
  await deleteHousehold('H1');
  assert.deepEqual(names(), ['Pat Lee']);
  assert.deepEqual(await openRepliesOf('H1'), [], 'a household already erased matches nothing');
});

test('the Erase page offers the household’s shared-password replies, and deletes them on Erase', async () => {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
  const csv = [header, ['H1', 'H1-1', 'Pat', 'Lee', 'pat@example.com', '', ...slugs.map(() => 'Y')].join(',')].join('\n');
  await importGuests(csv, 'https://x.test');
  await reply({ name: 'Pat Lee', email: 'pat@example.com' });
  const check = await render({ action: 'erase-check', id: 'H1' });
  assert.match(check, /Also delete the shared-password reply with the same email or phone as this household, from Pat Lee/);
  const [o] = await openRepliesOf('H1');
  const done = await render({ action: 'erase', id: 'H1', open_replies: o.id, mark: await householdMark('H1'), token: 'erase-h1' });
  assert.match(done, /Erased Pat Lee for good: .* and the shared-password reply with the same email or phone/);
  assert.deepEqual(names(), []);
});

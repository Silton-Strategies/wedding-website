// Guards for what Delete everything and Erase leave behind: Delete everything closes replies, so the shared-
// password form saves no new names or emails afterwards, and Erase takes a person's name out of another
// household's who-left list kept by an unfinished import. Each runs the site's own code on the local stand-in
// for D1, and fails if personal details can be saved or kept again.
import { register } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';

register('./support/astro-hooks.mjs', import.meta.url);
const { ensureSchema, db, setSetting } = await import('../src/lib/db.ts');
const { saveOpenReply, rsvpOpen } = await import('../src/lib/rsvp.ts');
const { importGuests, deleteEverything, deleteHousehold } = await import('../src/lib/admin.ts');

const slugs = config.events.map((e) => e.slug);
const header = ['household_id', 'person_id', 'first', 'last', ...slugs.map((s) => s.replace(/-/g, '_'))].join(',');
const sheet = (...rows) => [header, ...rows.map((r) => [...r, ...slugs.map(() => 'Y')].join(','))].join('\n');

async function site() {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false' };
  await ensureSchema();
}

test('after Delete everything, the shared-password form saves no new reply', async () => {
  await site();
  await deleteEverything();
  assert.equal(await rsvpOpen(), false);
  const f = new FormData();
  f.set('name', 'Late Guest'); f.set('email', 'late@example.com'); f.set('attending', 'yes'); f.set('adults', '1');
  const r = await saveOpenReply(f);
  assert.notEqual(r.created, true);
  assert.equal((await db().prepare('SELECT COUNT(*) AS n FROM open_replies').first()).n, 0);
});

test('Erase takes the household’s people out of another household’s who-left list', async () => {
  await site();
  await importGuests(sheet(['A', 'A-1', 'Ann', 'Lee'], ['B', 'B-1', 'Bob', 'Lee'], ['B', 'B-2', 'Cy', 'Kim']), 'https://x.test');
  // An import stopped partway after Cy moved from A to B and Dee left A for good.
  await setSetting('import_lost_people', JSON.stringify([{ id: 'A', name: 'Ann Lee', who: ['Cy Kim', 'Dee Lee'], ids: ['B-2', 'A-9'] }, { id: 'B', name: 'Bob Lee', who: ['Eve Lee'], ids: ['B-7'] }]));
  await deleteHousehold('B');
  const left = JSON.parse((await db().prepare("SELECT value FROM settings WHERE key = 'import_lost_people'").first()).value);
  assert.deepEqual(left, [{ id: 'A', name: 'Ann Lee', who: ['Dee Lee'], ids: ['A-9'] }]);
});

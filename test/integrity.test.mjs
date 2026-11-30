// Guards for the ways a real guest list could be lost or exposed: demo and real data kept apart, imports that preview, stale forms and closed replies, run against the site's own code on a local stand-in
// for D1. Each one fails if the problem it guards against comes back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './support/d1.mjs';
import config from '../event.config.ts';
import { SAMPLE_SKIP } from './support/sample-shape.mjs';
import { demoDatabase } from './support/demo-database.mjs';

const { ensureSchema, db, setSetting } = await import('../src/lib/db.ts');
const { saveHouseholdReply } = await import('../src/lib/rsvp.ts');
const { importGuests, summary } = await import('../src/lib/admin.ts');
const { guestPassword, adminPassword } = await import('../src/lib/env.ts');

const slugs = config.events.map((e) => e.slug);
const col = (s) => s.replace(/-/g, '_');
const header = ['household_id', 'person_id', 'first', 'last', 'adult_or_child', 'plus_ones_allowed', ...slugs.map(col)].join(',');
const row = (...cells) => cells.join(',');
const all = slugs.map(() => 'Y');

async function site(env = {}) {
  globalThis.testEnv = { DB: fakeD1(), DEMO_MODE: 'false', ...env };
  await ensureSchema();
  return globalThis.testEnv.DB;
}
const count = (sql) => db().prepare(sql).first('n');
const household = async (id) => {
  const { loadHousehold } = await import('../src/lib/db.ts');
  return loadHousehold(id);
};

test('a demo refuses a database already used by a real event', { skip: SAMPLE_SKIP }, async () => {
  const DB = await site();
  globalThis.testEnv = { DB: fakeD1(DB.sqlite), DEMO_MODE: 'true' };
  await assert.rejects(ensureSchema(), /belongs to a real event/);
});

test('a demo refuses an unmarked database that already holds guests', { skip: SAMPLE_SKIP }, async () => {
  // An older database: the tables and a household, but no purpose mark yet.
  const DB = await site();
  DB.sqlite.exec("INSERT INTO households (id, name) VALUES ('H1', 'Someone'); DELETE FROM settings WHERE key = 'purpose'");
  globalThis.testEnv = { DB: fakeD1(DB.sqlite), DEMO_MODE: 'true' };
  await assert.rejects(ensureSchema(), /already holds guests/);
});

test('a real site refuses the demo database', async () => {
  const DB = await demoDatabase();
  globalThis.testEnv = { DB: fakeD1(DB.sqlite), DEMO_MODE: 'false' };
  await assert.rejects(ensureSchema(), /made for demo mode/);
});

test('the published demo passwords never open a real site', async () => {
  await site({ GUEST_PASSWORD: 'Welcome', ADMIN_PASSWORD: 'demo-admin-password' });
  assert.equal(guestPassword(), undefined);
  assert.equal(adminPassword(), undefined);
});

test('an import preview changes nothing', async () => {
  await site();
  const r = await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test', { preview: true });
  assert.equal(r.previewOnly, true);
  assert.equal(r.added, 1);
  assert.equal(await count('SELECT COUNT(*) AS n FROM households'), 0);
});

test('a misspelled event column or a missing one stops the import before anything changes', async () => {
  await site();
  const typo = [header.replace(col(slugs[0]), `${col(slugs[0])}x`), row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all)].join('\n');
  const r = await importGuests(typo, 'https://x.test');
  assert.ok(r.blockers.length >= 1);
  assert.equal(await count('SELECT COUNT(*) AS n FROM households'), 0);
});

test('a person_id reused for someone else in another household stops the import and keeps their answers', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  const h = await household('H1');
  await saveHouseholdReply(h.household, h.people, h.invitations, new FormData());
  const form = new FormData();
  form.set('by', 'H1-1');
  for (const s of slugs) form.set(`a:H1-1:${s}`, 'yes');
  await saveHouseholdReply(h.household, h.people, h.invitations, form);
  const r = await importGuests([header, row('H2', 'H1-1', 'Lee', 'Other', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  assert.equal(r.blockers.length, 1);
  assert.equal(await count("SELECT COUNT(*) AS n FROM replies WHERE person_id = 'H1-1'"), slugs.length);
  assert.equal(await count("SELECT COUNT(*) AS n FROM households WHERE id = 'H2'"), 0);
});

test('a failed import saves no link that nobody was shown', async () => {
  const DB = await site();
  DB.failBatchWith = /SET code_hash/;
  const r = await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  assert.equal(r.links.length, 0);
  assert.match(r.problems[0], /stopped partway/);
  assert.equal(await count('SELECT COUNT(*) AS n FROM households WHERE code_hash IS NOT NULL'), 0);
  // Importing the same sheet again finishes the job and shows the link.
  const again = await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  assert.equal(again.links.length, 1);
});

test('a reply sent from a form opened before someone else saved is not saved over theirs', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all), row('H1', 'H1-2', 'Sam', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  const h = await household('H1');
  const answer = (v) => {
    const f = new FormData();
    f.set('by', 'H1-1');
    f.set('rev', h.household.rev ?? '');
    for (const s of slugs) for (const p of ['H1-1', 'H1-2']) f.set(`a:${p}:${s}`, v);
    return f;
  };
  assert.equal((await saveHouseholdReply(h.household, h.people, h.invitations, answer('yes'))).stale, undefined);
  // The second form was opened at the same time, so it still carries the old version.
  assert.equal((await saveHouseholdReply(h.household, h.people, h.invitations, answer('no'))).stale, 'changed');
  assert.equal(await count('SELECT COUNT(*) AS n FROM replies WHERE attending = 1'), slugs.length * 2);
});

test('closing replies stops a save that was already on its way', async () => {
  await site();
  await importGuests([header, row('H1', 'H1-1', 'Pat', 'Tester', 'adult', 0, ...all)].join('\n'), 'https://x.test');
  const h = await household('H1');
  await setSetting('rsvp_closed', '1');
  const f = new FormData();
  for (const s of slugs) f.set(`a:H1-1:${s}`, 'yes');
  f.set('by', 'H1-1');
  assert.equal((await saveHouseholdReply(h.household, h.people, h.invitations, f)).stale, 'closed');
  assert.equal(await count('SELECT COUNT(*) AS n FROM replies'), 0);
});

test('a big household with guests saves without going over D1’s 100 value limit', async () => {
  await site();
  const rows = Array.from({ length: 40 }, (_, i) => row('H1', `H1-${i + 1}`, `P${i + 1}`, 'Tester', 'adult', 3, ...all));
  await importGuests([header, ...rows].join('\n'), 'https://x.test');
  const h = await household('H1');
  const f = new FormData();
  f.set('by', 'H1-1');
  for (const p of h.people) for (const s of slugs) f.set(`a:${p.id}:${s}`, 'yes');
  // Each person names one guest and says no to a second.
  for (let i = 1; i <= 40; i++) { f.set(`plus:H1-${i}:1`, `Guest ${i}`); f.set(`bring:H1-${i}:2`, 'no'); }
  const r = await saveHouseholdReply(h.household, h.people, h.invitations, f);
  assert.deepEqual(r, { missing: [] });
  assert.equal(await count("SELECT COUNT(*) AS n FROM people WHERE plus_one_of IS NOT NULL"), 40);
});

test('shared-password replies are never added to the guest list totals', async () => {
  await site();
  await db().prepare("INSERT INTO open_replies (id, name, email, attending, adults, children) VALUES ('o1', 'Anyone', 'a@example.com', 1, 50, 0)").run();
  const s = await summary();
  assert.ok(s.counts.every((c) => c.yesAdults === 0));
  assert.equal(s.openCount.yesAdults, 50);
});
